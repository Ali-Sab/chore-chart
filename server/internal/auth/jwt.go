package auth

import (
	"crypto/rsa"
	"fmt"

	"github.com/golang-jwt/jwt/v5"
)

// VerifyToken parses and validates an RS256 JWT, returning its claims.
func VerifyToken(tokenStr string, pub *rsa.PublicKey) (jwt.MapClaims, error) {
	token, err := jwt.ParseWithClaims(tokenStr, jwt.MapClaims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return pub, nil
	})
	if err != nil {
		return nil, err
	}
	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok || !token.Valid {
		return nil, fmt.Errorf("invalid token")
	}
	return claims, nil
}

// accessAudience is the aud account-manager puts in this app's access tokens.
// It is not OAUTH_CLIENT_ID: the dev env uses a different client id.
const accessAudience = "chore-chart"

// VerifyAccessToken validates the access token of a signed-in request.
// VerifyToken is looser because backchannel logout tokens use it.
func VerifyAccessToken(tokenStr string, pub *rsa.PublicKey, issuer string) (jwt.MapClaims, error) {
	if issuer == "" {
		// jwt.WithIssuer("") skips the check.
		return nil, fmt.Errorf("no issuer configured")
	}
	claims := jwt.MapClaims{}
	_, err := jwt.ParseWithClaims(tokenStr, claims, func(*jwt.Token) (any, error) { return pub, nil },
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithIssuer(issuer),
		jwt.WithAudience(accessAudience),
		jwt.WithExpirationRequired())
	if err != nil {
		return nil, err
	}
	if sub, _ := claims["sub"].(string); sub == "" {
		return nil, fmt.Errorf("token has no sub")
	}
	if v, ok := claims["mfaPending"]; ok && v != false {
		return nil, fmt.Errorf("sign-in is not complete")
	}
	return claims, nil
}
