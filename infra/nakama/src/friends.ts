/// <reference path="../types/nakama-runtime/index.d.ts" />

// Enforce account eligibility at Nakama, including clients which bypass the portal.
function requirePlayHubGoogleFriend(ctx: nkruntime.Context, nk: nkruntime.Nakama): void {
  if (!ctx.userId || !nk.accountGetId(ctx.userId).user.googleId) {
    throw { code: 7, message: 'Google 계정을 연결하면 친구 기능을 사용할 수 있어요.' };
  }
}

var beforePlayHubListFriends: nkruntime.BeforeHookFunction<nkruntime.ListFriendsRequest> = function (ctx, _logger, nk, request) {
  // Guests can block (anyone may DM them), so they may read their block list. Friends stay Google-only.
  if (!request || request.state !== 3) requirePlayHubGoogleFriend(ctx, nk);
  return request;
};
var beforePlayHubListFriendsOfFriends: nkruntime.BeforeHookFunction<nkruntime.ListFriendsOfFriendsRequest> = function (ctx, _logger, nk, request) {
  requirePlayHubGoogleFriend(ctx, nk);
  return request;
};

var beforePlayHubAddFriends: nkruntime.BeforeHookFunction<nkruntime.AddFriendsRequest> = function (ctx, _logger, nk, request) {
  requirePlayHubGoogleFriend(ctx, nk);
  // Resolve usernames too, so direct API calls cannot evade target eligibility.
  var targets: nkruntime.User[] = [];
  if (request.ids && request.ids.length) {
    var byId = nk.usersGetId(request.ids);
    if (byId.length !== request.ids.length) throw { code: 3, message: '친구 대상 정보를 확인해 주세요.' };
    targets = targets.concat(byId);
  }
  if (request.usernames && request.usernames.length) {
    var byName = nk.usersGetUsername(request.usernames);
    if (byName.length !== request.usernames.length) throw { code: 3, message: '친구 대상 정보를 확인해 주세요.' };
    targets = targets.concat(byName);
  }
  if (!targets.length) throw { code: 3, message: '친구를 선택해 주세요.' };
  for (var i = 0; i < targets.length; i++) {
    if (targets[i].userId === ctx.userId) throw { code: 3, message: '본인에게는 친구 신청을 보낼 수 없습니다.' };
    if (!targets[i].googleId) throw { code: 7, message: 'Google 계정을 연결한 사용자에게만 친구 신청을 보낼 수 있어요.' };
  }
  return request;
};

// Nakama resolves registered functions by their global names in InitModule.
var denyPlayHubFriendImport = function (): never {
  throw { code: 7, message: '친구 가져오기는 지원하지 않습니다.' };
};
