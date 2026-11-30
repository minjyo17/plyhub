/// <reference path="../types/nakama-runtime/index.d.ts" />

// Keep the same public nickname rules as the portal. Google displayName is separate.
var beforePlayHubUpdateAccount: nkruntime.BeforeHookFunction<nkruntime.UserUpdateAccount> = function (_ctx, _logger, _nk, request) {
  if (request.username !== undefined && (request.username.trim() !== request.username || !/^[a-zA-Z0-9_가-힣]{2,20}$/.test(request.username))) {
    throw { code: 3, message: '닉네임은 한글, 영문, 숫자, 밑줄(_)로 2~20자 입력해 주세요.' };
  }
  return request;
};
