// 방 채팅: 포털의 채팅 SDK(joinChat)를 그대로 쓴다. 방 코드가 채팅 키 → 채널은 `<gameId>:<코드>`.
// 저장·욕설 필터는 포털과 서버가 한다. 여기는 화면(목록·입력)만 맡는다.
import type { Chat, ChatMessage, PlayHub } from '@playhub/game-sdk';

const KEEP = 60;

/** 게스트 기본 이름(guest_7bfe306c…)은 "게스트 7bfe"로 (포털 채팅과 같은 규칙) */
export function niceName(name: string): string {
  const guest = /^guest_([0-9a-f]{4})[0-9a-f]*$/i.exec(name.trim())?.[1];
  return guest ? `게스트 ${guest.toLowerCase()}` : name.trim() || '친구';
}

/** 채팅 칸(#chat, #chat-log, #chat-input, #chat-send)을 붙인다 */
export function setupChat(sdk: PlayHub) {
  const box = document.getElementById('chat') as HTMLElement;
  const log = document.getElementById('chat-log') as HTMLOListElement;
  const input = document.getElementById('chat-input') as HTMLInputElement;
  const send = document.getElementById('chat-send') as HTMLButtonElement;
  let chat: Chat | null = null;
  let key = '';
  let ticket = 0;

  const line = (text: string, cls: string, who?: string) => {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    if (who) {
      const b = document.createElement('b');
      b.textContent = who;
      li.append(b);
    }
    li.append(document.createTextNode(text));
    log.append(li);
    while (log.children.length > KEEP) log.firstElementChild!.remove();
    log.scrollTop = log.scrollHeight;
  };
  const show = (m: ChatMessage) => {
    const mine = m.from.userId === sdk.user.userId;
    line(m.text, mine ? 'mine' : '', mine ? undefined : niceName(m.from.displayName));
  };
  const enable = (on: boolean) => (input.disabled = send.disabled = !on);

  async function open(code: string) {
    if (code === key) return; // 같은 방이면 그대로 (대기실 ↔ 대전 ↔ 다시 하기)
    close();
    const my = ++ticket;
    key = code;
    log.replaceChildren();
    box.hidden = false;
    enable(false);
    line('채팅에 연결하는 중…', 'note');
    try {
      const c = await sdk.joinChat(code);
      if (my !== ticket) return void c.leave().catch(() => {});
      chat = c;
      log.replaceChildren();
      c.history.forEach(show);
      if (!c.history.length) line('방 친구들과 이야기해 보세요.', 'note');
      c.onMessage(show);
      c.onClose(() => {
        if (chat !== c) return;
        chat = null;
        key = ''; // 방에 다시 연결되면 open()이 채팅도 다시 연다
        enable(false);
        line('채팅 연결이 끊겼어요.', 'note');
      });
      enable(true);
    } catch {
      if (my === ticket) line('채팅에 연결하지 못했어요.', 'note');
    }
  }

  function close() {
    ticket++;
    key = '';
    void chat?.leave().catch(() => {});
    chat = null;
    box.hidden = true;
  }

  async function submit() {
    const text = input.value.trim();
    if (!chat || !text) return;
    input.value = '';
    try {
      await chat.send(text);
    } catch (e) {
      line((e as { code?: string }).code === 'RATE_LIMITED' ? '조금 천천히 보내 주세요.' : '보내지 못했어요.', 'note');
    }
  }
  send.addEventListener('click', () => void submit());
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // 글자 입력이 게임 조작으로 가지 않게
    if (e.key === 'Enter' && !e.isComposing) void submit();
    if (e.key === 'Escape') input.blur();
  });

  return { open, close };
}
