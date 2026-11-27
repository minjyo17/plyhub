/// <reference path="../types/nakama-runtime/index.d.ts" />

// This is an extra audience restriction, NOT a JWT signature verifier.
// Returning normally only allows the request to reach Nakama's built-in Google verification.
function requirePlayHubGoogleAudience(clientId: string | undefined, token: string | undefined, nk: nkruntime.Nakama): void {
  if (!clientId || !/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    throw { code: 9, message: 'Google sign-in is not configured on this server.' };
  }
  try {
    if (!token || token.length > 16384) throw new Error('Invalid token');
    var parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[2] || !/^[A-Za-z0-9_-]+$/.test(parts[1])) throw new Error('Invalid JWT');
    var payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (payload.length % 4) payload += '=';
    var claims = JSON.parse(nk.binaryToString(nk.base64Decode(payload)));
    // Web Google Identity Services returns a single client ID in aud.
    if (!claims || claims.aud !== clientId || (claims.azp !== undefined && claims.azp !== clientId)) throw new Error('Wrong client');
  } catch (_) {
    // Never log tokens or decoded personal information.
    throw { code: 16, message: 'Google credential is not valid for PlayHub.' };
  }
}

// Nakama's runtime registry resolves handlers by their module-global name.
var beforePlayHubGoogleLogin: nkruntime.BeforeHookFunction<nkruntime.AuthenticateGoogleRequest> = function (ctx, _logger, nk, request) {
  requirePlayHubGoogleAudience(ctx.env.GOOGLE_CLIENT_ID, request.account && request.account.token, nk);
  return request;
};
var beforePlayHubGoogleLink: nkruntime.BeforeHookFunction<nkruntime.AccountGoogle> = function (ctx, _logger, nk, request) {
  requirePlayHubGoogleAudience(ctx.env.GOOGLE_CLIENT_ID, request.token, nk);
  return request;
};
