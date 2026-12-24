package auth

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const testIssuer = "https://auth.example.com"

// validClaims returns the claims of an access token that the middleware accepts.
func validClaims() jwt.MapClaims {
	return jwt.MapClaims{
		"iss": testIssuer,
		"aud": "chore-chart",
		"sub": "user1",
		"exp": time.Now().Add(time.Hour).Unix(),
	}
}

func generateTestKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generating test RSA key: %v", err)
	}
	return key
}

func signToken(t *testing.T, key *rsa.PrivateKey, claims jwt.MapClaims) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	s, err := tok.SignedString(key)
	if err != nil {
		t.Fatalf("signing token: %v", err)
	}
	return s
}

func okHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
}

func TestMiddleware_MissingCookie(t *testing.T) {
	key := generateTestKey(t)
	mw := NewMiddleware(NewStaticKeyProvider(&key.PublicKey), NewDenylist(), testIssuer)

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	w := httptest.NewRecorder()
	mw(okHandler()).ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Errorf("expected 401, got %d", w.Code)
	}
	var body map[string]string
	json.NewDecoder(w.Body).Decode(&body)
	if body["error"] != "unauthenticated" {
		t.Errorf("expected error=unauthenticated, got %q", body["error"])
	}
}

func TestMiddleware_EmptyCookie(t *testing.T) {
	key := generateTestKey(t)
	mw := NewMiddleware(NewStaticKeyProvider(&key.PublicKey), NewDenylist(), testIssuer)

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.AddCookie(&http.Cookie{Name: "cc_token", Value: ""})
	w := httptest.NewRecorder()
	mw(okHandler()).ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Errorf("expected 401, got %d", w.Code)
	}
}

func TestMiddleware_InvalidToken(t *testing.T) {
	key := generateTestKey(t)
	mw := NewMiddleware(NewStaticKeyProvider(&key.PublicKey), NewDenylist(), testIssuer)

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.AddCookie(&http.Cookie{Name: "cc_token", Value: "not.a.token"})
	w := httptest.NewRecorder()
	mw(okHandler()).ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Errorf("expected 401, got %d", w.Code)
	}
}

func TestMiddleware_TokenSignedWithWrongKey(t *testing.T) {
	serverKey := generateTestKey(t)
	attackerKey := generateTestKey(t)
	mw := NewMiddleware(NewStaticKeyProvider(&serverKey.PublicKey), NewDenylist(), testIssuer)

	token := signToken(t, attackerKey, validClaims())
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.AddCookie(&http.Cookie{Name: "cc_token", Value: token})
	w := httptest.NewRecorder()
	mw(okHandler()).ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Errorf("expected 401 for wrong-key token, got %d", w.Code)
	}
}

func TestMiddleware_ExpiredToken(t *testing.T) {
	key := generateTestKey(t)
	mw := NewMiddleware(NewStaticKeyProvider(&key.PublicKey), NewDenylist(), testIssuer)

	claims := validClaims()
	claims["exp"] = time.Now().Add(-time.Hour).Unix()
	token := signToken(t, key, claims)
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.AddCookie(&http.Cookie{Name: "cc_token", Value: token})
	w := httptest.NewRecorder()
	mw(okHandler()).ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Errorf("expected 401 for expired token, got %d", w.Code)
	}
}

func TestMiddleware_ValidToken(t *testing.T) {
	key := generateTestKey(t)
	mw := NewMiddleware(NewStaticKeyProvider(&key.PublicKey), NewDenylist(), testIssuer)

	token := signToken(t, key, validClaims())
	req := httptest.NewRequest(http.MethodGet, "/api/schedule", nil)
	req.AddCookie(&http.Cookie{Name: "cc_token", Value: token})
	w := httptest.NewRecorder()
	mw(okHandler()).ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for valid token, got %d", w.Code)
	}
}

// serveWithToken runs one request through the middleware and returns the status
// and the username that reached the next handler.
func serveWithToken(key *rsa.PrivateKey, token string) (int, string) {
	mw := NewMiddleware(NewStaticKeyProvider(&key.PublicKey), NewDenylist(), testIssuer)
	var username string
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		username, _ = r.Context().Value(UsernameKey).(string)
		w.WriteHeader(http.StatusOK)
	})
	req := httptest.NewRequest(http.MethodGet, "/api/me", nil)
	req.AddCookie(&http.Cookie{Name: "cc_token", Value: token})
	w := httptest.NewRecorder()
	mw(next).ServeHTTP(w, req)
	return w.Code, username
}

func TestMiddleware_AccessClaims(t *testing.T) {
	key := generateTestKey(t)
	set := func(name string, v any) func(jwt.MapClaims) {
		return func(c jwt.MapClaims) { c[name] = v }
	}
	drop := func(names ...string) func(jwt.MapClaims) {
		return func(c jwt.MapClaims) {
			for _, n := range names {
				delete(c, n)
			}
		}
	}

	for _, tc := range []struct {
		name   string
		change func(jwt.MapClaims)
		want   int
	}{
		{"unchanged", func(jwt.MapClaims) {}, http.StatusOK},
		{"aud as list", set("aud", []string{"chore-chart"}), http.StatusOK},
		{"admin true", set("admin", true), http.StatusOK},
		{"mfaPending false", set("mfaPending", false), http.StatusOK},
		{"mfaPending true", set("mfaPending", true), http.StatusUnauthorized},
		{"mfaPending string true", set("mfaPending", "true"), http.StatusUnauthorized},
		{"mfaPending string false", set("mfaPending", "false"), http.StatusUnauthorized},
		{"mfaPending number", set("mfaPending", 1), http.StatusUnauthorized},
		{"mfaPending null", set("mfaPending", nil), http.StatusUnauthorized},
		{"no aud", drop("aud"), http.StatusUnauthorized},
		{"aud gamebacklog", set("aud", "gamebacklog"), http.StatusUnauthorized},
		{"aud account-manager", set("aud", "account-manager"), http.StatusUnauthorized},
		{"aud list without this app", set("aud", []string{"gamebacklog"}), http.StatusUnauthorized},
		{"no iss", drop("iss"), http.StatusUnauthorized},
		{"other iss", set("iss", "https://other.example"), http.StatusUnauthorized},
		{"iss with trailing slash", set("iss", testIssuer+"/"), http.StatusUnauthorized},
		{"no exp", drop("exp"), http.StatusUnauthorized},
		{"no sub", drop("sub"), http.StatusUnauthorized},
		{"empty sub", set("sub", ""), http.StatusUnauthorized},
		{"numeric sub", set("sub", 7), http.StatusUnauthorized},
		{"MFA step shape", func(c jwt.MapClaims) {
			delete(c, "aud")
			c["mfaPending"] = true
		}, http.StatusUnauthorized},
		{"logout shape", func(c jwt.MapClaims) {
			delete(c, "aud")
			c["events"] = map[string]any{"http://schemas.openid.net/event/backchannel-logout": map[string]any{}}
		}, http.StatusUnauthorized},
	} {
		t.Run(tc.name, func(t *testing.T) {
			claims := validClaims()
			tc.change(claims)
			code, username := serveWithToken(key, signToken(t, key, claims))
			if code != tc.want {
				t.Errorf("expected %d, got %d", tc.want, code)
			}
			wantUser := ""
			if tc.want == http.StatusOK {
				wantUser = "user1"
			}
			if username != wantUser {
				t.Errorf("expected username %q in context, got %q", wantUser, username)
			}
		})
	}
}

// account-manager signs with RS256 only.
func TestMiddleware_RejectsOtherRSAAlgorithm(t *testing.T) {
	key := generateTestKey(t)
	token, err := jwt.NewWithClaims(jwt.SigningMethodRS384, validClaims()).SignedString(key)
	if err != nil {
		t.Fatalf("signing token: %v", err)
	}
	if code, _ := serveWithToken(key, token); code != http.StatusUnauthorized {
		t.Errorf("expected 401 for RS384 token, got %d", code)
	}
}

func TestVerifyAccessToken_ReturnsClaims(t *testing.T) {
	key := generateTestKey(t)
	claims, err := VerifyAccessToken(signToken(t, key, validClaims()), &key.PublicKey, testIssuer)
	if err != nil {
		t.Fatalf("VerifyAccessToken: %v", err)
	}
	if claims["sub"] != "user1" {
		t.Errorf("expected sub user1, got %v", claims["sub"])
	}
}

// jwt.WithIssuer("") skips the issuer check, so an empty issuer must fail.
func TestVerifyAccessToken_EmptyIssuer(t *testing.T) {
	key := generateTestKey(t)
	if _, err := VerifyAccessToken(signToken(t, key, validClaims()), &key.PublicKey, ""); err == nil {
		t.Error("expected an error for an empty issuer, got nil")
	}
}
