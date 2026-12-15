/// <reference path="../types/nakama-runtime/index.d.ts" />

// Nakama expects InitModule in the global scope, not an ES module export.
const InitModule: nkruntime.InitModule = function (_ctx, logger, nk, _initializer) {
  // Nakama 3.37 verifies Google's signature/issuer/expiry but not our client audience.
  // Restrict BOTH login and linking before Nakama performs its cryptographic verification.
  _initializer.registerBeforeAuthenticateGoogle(beforePlayHubGoogleLogin);
  _initializer.registerBeforeLinkGoogle(beforePlayHubGoogleLink);
  _initializer.registerBeforeUpdateAccount(beforePlayHubUpdateAccount);
  _initializer.registerBeforeAuthenticateDevice(beforePlayHubDeviceLogin);
  _initializer.registerBeforeGetAccount(beforePlayHubGetAccount);
  // Registration must be directly in InitModule for Nakama's static hook discovery.
  _initializer.registerBeforeListFriends(beforePlayHubListFriends);
  _initializer.registerBeforeAddFriends(beforePlayHubAddFriends);
  // Block and unblock (DeleteFriends) are open to guests too: anyone may DM them, so anyone must be able to block.
  // A guest has no friend edges to delete, since AddFriends needs Google on both sides.
  _initializer.registerBeforeListFriendsOfFriends(beforePlayHubListFriendsOfFriends);
  _initializer.registerBeforeImportFacebookFriends(denyPlayHubFriendImport);
  _initializer.registerBeforeImportSteamFriends(denyPlayHubFriendImport);
  _initializer.registerRtAfter('MatchCreate', afterPlayHubRoomCreate);
  _initializer.registerRtAfter('MatchJoin', afterPlayHubRoomJoin);
  _initializer.registerRtBefore('ChannelJoin', beforePlayHubDirectJoin);
  _initializer.registerRtBefore('ChannelMessageSend', beforePlayHubDirectSend);
  _initializer.registerRtAfter('ChannelMessageSend', afterPlayHubDirectSend);
  _initializer.registerRtBefore('ChannelMessageUpdate', beforePlayHubChatEdit);
  _initializer.registerRtBefore('ChannelMessageRemove', beforePlayHubChatEdit);
  _initializer.registerRpc('playhub_direct_chats', rpcPlayHubDirectChats);
  _initializer.registerRpc('playhub_invites', rpcPlayHubInvites);
  _initializer.registerRpc('playhub_yacht_room', rpcYachtRoom);
  _initializer.registerRpc('playhub_lobby', rpcLobby);
  _initializer.registerMatch('playhub_lobby', {matchInit: lobbyMatchInit, matchJoinAttempt: lobbyMatchJoinAttempt, matchJoin: lobbyMatchJoin, matchLeave: lobbyMatchLeave, matchLoop: lobbyMatchLoop, matchTerminate: lobbyMatchTerminate, matchSignal: lobbyMatchSignal});
  _initializer.registerMatch('playhub_yacht', {matchInit: yachtMatchInit, matchJoinAttempt: yachtMatchJoinAttempt, matchJoin: yachtMatchJoin, matchLeave: yachtMatchLeave, matchLoop: yachtMatchLoop, matchTerminate: yachtMatchTerminate, matchSignal: yachtMatchSignal});
  // Idempotent: an existing leaderboard and its scores are kept on restart.
  // Stage 3 will use this ID for the test game's score submission.
  nk.leaderboardCreate(
    'playhub-test',
    false, // Client score writes are allowed for this local demo.
    nkruntime.SortOrder.DESCENDING,
    nkruntime.Operator.BEST,
    null, // No scheduled score reset.
    { gameId: 'test-game', title: 'PlayHub test leaderboard' },
    true,
  )
  nk.leaderboardCreate(
    'playhub-snake', false, nkruntime.SortOrder.DESCENDING,
    nkruntime.Operator.BEST, null,
    { gameId: 'snake', title: 'Snake Garden' }, true,
  )
  nk.leaderboardCreate(
    'playhub-cosmic-merge', false, nkruntime.SortOrder.DESCENDING,
    nkruntime.Operator.BEST, null,
    { gameId: 'cosmic-merge', title: '코스믹 머지' }, true,
  )
  nk.leaderboardCreate(
    'playhub-mungtari', false, nkruntime.SortOrder.DESCENDING,
    nkruntime.Operator.BEST, null,
    { gameId: 'mungtari', title: '멍타리 대전' }, true,
  )
  nk.leaderboardCreate(
    'playhub-block-drop', false, nkruntime.SortOrder.DESCENDING,
    nkruntime.Operator.BEST, null,
    { gameId: 'block-drop', title: '블록 드롭' }, true,
  )
  nk.leaderboardCreate('playhub-yacht', true, nkruntime.SortOrder.DESCENDING, nkruntime.Operator.BEST, null, {gameId:'yacht',title:'행운의 주사위'}, true);
  nk.leaderboardCreate(
    'playhub-bath-dodge', false, nkruntime.SortOrder.DESCENDING,
    nkruntime.Operator.BEST, null,
    { gameId: 'bath-dodge', title: '목욕 싫어 멍!' }, true,
  )
  logger.info('PlayHub leaderboards ready: playhub-yacht, playhub-test, playhub-snake, playhub-cosmic-merge, playhub-mungtari, playhub-bath-dodge, playhub-block-drop')
}
