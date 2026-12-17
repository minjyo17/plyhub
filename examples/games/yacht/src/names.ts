/** 게스트 기본 이름(guest_7bfe306c…)은 "게스트 7bfe"로 (포털 채팅과 같은 규칙) */
export function niceName(name: string): string {
  const guest = /^guest_([0-9a-f]{4})[0-9a-f]*$/i.exec(name.trim())?.[1];
  return guest ? `게스트 ${guest.toLowerCase()}` : name.trim() || '친구';
}
