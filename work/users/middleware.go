package users

import (
	"kptv-proxy/work/utils"
	"net"
	"net/http"
	"strings"
)

const sessionCookieName = "kptv_session"

// RequireAuth wraps a handler, allowing access only to authenticated sessions
// or valid API tokens. Browser requests are redirected to /login, API requests
// get a 401 JSON response.
func RequireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if isAuthenticated(r) {
			next(w, r)
			return
		}

		// API requests get a JSON 401
		if isAPIRequest(r) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			utils.WriteJSON(w, map[string]string{
				"error": "unauthorized",
			})
			return
		}

		// Browser requests get redirected to login
		http.Redirect(w, r, "/login", http.StatusFound)
	}
}

// RequireSession wraps a handler requiring a valid authenticated session.
// Bearer tokens are not accepted to prevent privilege escalation.
func RequireSession(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if cookie, err := r.Cookie(sessionCookieName); err == nil {
			if GetSession(cookie.Value) != nil {
				next(w, r)
				return
			}
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		utils.WriteJSON(w, map[string]string{
			"error": "unauthorized",
		})
	}
}

// RequireAuthWithPerm wraps a handler requiring both authentication and a
// specific permission. Only applies permission checks to token-based auth —
// session-based (admin) auth always has full access.
func RequireAuthWithPerm(perm int, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// Check session first — full access
		if cookie, err := r.Cookie(sessionCookieName); err == nil {
			if GetSession(cookie.Value) != nil {
				next(w, r)
				return
			}
		}

		// Check API token with permission
		token := extractBearerToken(r)
		if token != "" {
			if checkTokenPermission(token, perm) {
				next(w, r)
				return
			}
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		utils.WriteJSON(w, map[string]string{
			"error": "unauthorized",
		})
	}
}

// isAuthenticated checks for a valid session cookie or bearer token.
func isAuthenticated(r *http.Request) bool {
	// Check session cookie
	if cookie, err := r.Cookie(sessionCookieName); err == nil {
		if GetSession(cookie.Value) != nil {
			return true
		}
	}

	// Check bearer token
	token := extractBearerToken(r)
	if token == "" {
		return false
	}

	return checkTokenPermission(token, PermRead)
}

// checkTokenPermission verifies a raw token string has the given permission.
// Successful lookups are cached briefly; the cache is flushed whenever the token
// table changes.
func checkTokenPermission(rawToken string, perm int) bool {
	hash := HashToken(rawToken)

	if permissions, ok := lookupTokenCache(hash); ok {
		return HasPermission(permissions, perm)
	}

	t, err := GetTokenByHash(hash)
	if err != nil {
		return false
	}

	storeTokenCache(hash, t.Permissions)
	return HasPermission(t.Permissions, perm)
}

// extractBearerToken pulls the token from the Authorization header.
func extractBearerToken(r *http.Request) string {
	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		return ""
	}
	return strings.TrimPrefix(header, "Bearer ")
}

// isAPIRequest returns true if the request is likely from an API client
// rather than a browser.
func isAPIRequest(r *http.Request) bool {
	return strings.HasPrefix(r.URL.Path, "/api/") ||
		r.Header.Get("Accept") == "application/json" ||
		r.Header.Get("Content-Type") == "application/json"
}

// RequireLocalNetwork blocks requests from non-RFC1918 addresses.
func RequireLocalNetwork(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ip := realIP(r)
		if !isPrivateIP(ip) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		next(w, r)
	}
}

// realIP extracts the client IP. X-Forwarded-For is client-controlled, so it is
// only honored when the immediate TCP peer is loopback (i.e. a reverse proxy on
// this host). Otherwise a public client could send "X-Forwarded-For: 10.0.0.1"
// to spoof a private address and bypass RequireLocalNetwork. When the peer is
// not loopback, the direct connection address (which cannot be spoofed) is used.
func realIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}

	if peer := net.ParseIP(host); peer != nil && peer.IsLoopback() {
		if fwd := r.Header.Get("X-Forwarded-For"); fwd != "" {
			// X-Forwarded-For can be a comma-separated list — take the first
			parts := strings.Split(fwd, ",")
			return strings.TrimSpace(parts[0])
		}
	}
	return host
}

// privateNetworks is the RFC1918 and loopback set, parsed once at startup rather
// than on every request.
var privateNetworks = func() []*net.IPNet {
	cidrs := []string{
		"10.0.0.0/8",
		"172.16.0.0/12",
		"192.168.0.0/16",
		"127.0.0.0/8",
		"::1/128",
	}

	networks := make([]*net.IPNet, 0, len(cidrs))
	for _, cidr := range cidrs {
		if _, network, err := net.ParseCIDR(cidr); err == nil {
			networks = append(networks, network)
		}
	}
	return networks
}()

// isPrivateIP returns true if the IP is RFC1918 or localhost.
func isPrivateIP(ipStr string) bool {
	ip := net.ParseIP(ipStr)
	if ip == nil {
		return false
	}

	for _, network := range privateNetworks {
		if network.Contains(ip) {
			return true
		}
	}
	return false
}
