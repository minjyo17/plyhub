/// <reference path="../types/nakama-runtime/index.d.ts" />

// Public nicknames are independent of Google's private display name.
var PLAYHUB_NICKNAME_MAX = 12;
var PLAYHUB_LEGACY_GUEST = /^guest_[0-9a-f]{16}$/i;

function playHubAnimalName(seed: string, attempt: number): string {
  var moods = ['웃는', '졸린', '신난', '맑은', '작은', '용감'];
  var animals = ['수달', '토끼', '고양이', '강아지', '펭귄', '여우', '판다', '참새'];
  var hash = 2166136261;
  var text = seed + ':' + attempt;
  for (var i = 0; i < text.length; i++) hash = ((hash * 31) + text.charCodeAt(i)) >>> 0;
  return moods[hash % moods.length] + animals[Math.floor(hash / moods.length) % animals.length]
    + '_' + ('000000' + (hash % 1000000)).slice(-6);
}

function playHubAvailableAnimal(nk: nkruntime.Nakama, seed: string, attempt: number): string | null {
  var name = playHubAnimalName(seed, attempt);
  return nk.usersGetUsername([name]).length ? null : name;
}

var beforePlayHubDeviceLogin: nkruntime.BeforeHookFunction<nkruntime.AuthenticateDeviceRequest> = function(_ctx, _logger, nk, request) {
  // New accounts receive the name before Nakama issues their session token.
  // Existing device accounts keep their username; GetAccount migrates old defaults.
  if (!request.username || PLAYHUB_LEGACY_GUEST.test(request.username)) {
    var seed = request.account && request.account.id;
    if (!seed) return request;
    for (var attempt = 0; attempt < 32; attempt++) {
      var name = playHubAvailableAnimal(nk, seed, attempt);
      if (name) { request.username = name; return request; }
    }
    throw { code: 8, message: '게스트 이름을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
  if (!/^[a-zA-Z0-9_가-힣]{2,12}$/.test(request.username)) {
    throw { code: 3, message: '닉네임은 한글, 영문, 숫자, 밑줄(_)로 2~12자 입력해 주세요.' };
  }
  return request;
};

var beforePlayHubGetAccount: nkruntime.BeforeHookFunction<void> = function(ctx, _logger, nk) {
  if (!ctx.userId) return;
  var account = nk.accountGetId(ctx.userId);
  var oldName = account.user.username || '';
  if (!PLAYHUB_LEGACY_GUEST.test(oldName)) return;
  // Only the old name generated from a linked device is eligible. Never rewrite
  // a custom nickname, even if it happens to look like another guest's default.
  var automatic = account.devices.some(function(device) {
    return 'guest_' + device.id.replace(/-/g, '').slice(0, 16) === oldName;
  });
  if (!automatic) return;
  for (var attempt = 0; attempt < 32; attempt++) {
    var name = playHubAvailableAnimal(nk, ctx.userId, attempt);
    if (!name) continue;
    try {
      // Compare-and-set prevents a concurrent profile edit or another tab's
      // migration from being overwritten. Only username/update_time are changed.
      nk.sqlExec('UPDATE users SET username = $1, update_time = now() WHERE id = $2 AND username = $3', [name, ctx.userId, oldName]);
      return;
    } catch (error) {
      // Retry only an actual name collision, not an ambiguous database failure.
      if (!nk.usersGetUsername([name]).length) throw error;
    }
  }
  throw { code: 8, message: '게스트 이름을 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.' };
};

var beforePlayHubUpdateAccount: nkruntime.BeforeHookFunction<nkruntime.UserUpdateAccount> = function (_ctx, _logger, _nk, request) {
  if (request.username !== undefined && (request.username.trim() !== request.username || !/^[a-zA-Z0-9_가-힣]{2,12}$/.test(request.username))) {
    throw { code: 3, message: '닉네임은 한글, 영문, 숫자, 밑줄(_)로 2~12자 입력해 주세요.' };
  }
  return request;
};
