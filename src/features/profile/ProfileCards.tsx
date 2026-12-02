"use client";

import { useId, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { CheckIcon } from "@/components/Icons";
import { useApp } from "@/features/app/AppShell";
import { useAuth } from "@/features/auth/AuthProvider";
import { normalizeNickname, validateNickname, type NicknameProblem } from "@/lib/auth/signup";
import {
  AVATAR_LOOKS,
  NICKNAME_RULE_NOTICE,
  changeNicknameMessage,
  cooldownNotice,
  setAvatarMessage,
  type AvatarKey,
} from "@/lib/profile/profile";
import { changeNickname, setAvatar } from "./api";

// 내 정보 상단(아바타 + 닉네임)과 그 아래 변경 흐름.
// 규칙 검증·쿨다운·허용 목록의 최종 판단은 서버가 한다. 여기서는 미리 안내하고 결과 문구만 보여 준다.

const NICKNAME_PROBLEM: Record<NicknameProblem, string> = {
  required: "닉네임을 적어 주세요.",
  too_short: "닉네임은 2자 이상이어야 해요.",
  too_long: "닉네임은 12자까지 쓸 수 있어요.",
  invalid_chars: "한글·영문·숫자·밑줄만 쓸 수 있어요.",
};

type Message = { ok: boolean; text: string };

/** 내 정보 맨 위: 큰 아바타 + 닉네임 */
export function ProfileHead() {
  const { profile } = useApp();
  return (
    <div className="profile-head">
      <Avatar avatarKey={profile.avatarKey} size="lg" />
      <span className="profile-head-text">
        <span className="muted small">닉네임</span>
        <span className="profile-nickname">{profile.nickname}</span>
      </span>
    </div>
  );
}

/** 닉네임 변경 카드: [닉네임 변경] → 입력 + 규칙 안내 + 확인. 쿨다운 중이면 날짜 안내 + 버튼 비활성 */
export function NicknameCard() {
  const { profile } = useApp();
  const { reloadProfile } = useAuth();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  // 서버가 준 마지막 변경 시각으로 판단한다(최종 판단도 서버가 한다)
  const cooldown = cooldownNotice(profile.nicknameChangedAt, new Date());
  const locked = cooldown !== null;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nickname = normalizeNickname(value);
    const problem = validateNickname(nickname);
    if (problem) {
      // 형식이 틀린 입력은 서버에 보내지 않는다
      setMessage({ ok: false, text: NICKNAME_PROBLEM[problem] });
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await changeNickname(nickname);
    setBusy(false);
    if (result === "error") {
      setMessage({ ok: false, text: "닉네임을 바꾸지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요." });
      return;
    }
    setMessage({ ok: result.status === "ok", text: changeNicknameMessage(result) });
    if (result.status === "ok") {
      setValue("");
      setOpen(false);
    }
    // cooldown·ok 모두 서버 상태가 바뀌었을 수 있으니 다시 읽는다
    await reloadProfile();
  };

  return (
    <section className="card" aria-labelledby="nickname-title">
      <h2 id="nickname-title">닉네임</h2>
      {locked ? <p className="notice notice-info">{cooldown}</p> : null}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`notice ${message.ok ? "notice-success" : "notice-error"}`}>
          {message.text}
        </p>
      ) : null}
      {open ? (
        <form className="stack" onSubmit={(e) => void onSubmit(e)}>
          <div className="field">
            <label htmlFor={inputId}>새 닉네임</label>
            <input
              id={inputId}
              className="input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={profile.nickname}
              maxLength={12}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              aria-invalid={message !== null && !message.ok}
              aria-describedby={`${inputId}-rule`}
            />
            <p id={`${inputId}-rule`} className="muted small">
              {NICKNAME_RULE_NOTICE}
            </p>
          </div>
          <button
            type="submit"
            className="btn btn-brand btn-block btn-lg"
            disabled={busy || value.trim() === "" || locked}
          >
            {busy ? "바꾸는 중…" : "이 닉네임으로 변경"}
          </button>
          <button type="button" className="btn btn-block" onClick={() => setOpen(false)}>
            취소
          </button>
        </form>
      ) : (
        <button type="button" className="btn btn-block btn-lg" disabled={locked} onClick={() => setOpen(true)}>
          닉네임 변경
        </button>
      )}
    </section>
  );
}

/** 아바타 카드: [아바타 바꾸기] → 12개 격자에서 고르고 저장 */
export function AvatarCard() {
  const { profile } = useApp();
  const { reloadProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<AvatarKey>(profile.avatarKey);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const start = () => {
    setPicked(profile.avatarKey);
    setMessage(null);
    setOpen(true);
  };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const result = await setAvatar(picked);
    setBusy(false);
    if (result === "error") {
      setMessage({ ok: false, text: "아바타를 바꾸지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요." });
      return;
    }
    setMessage({ ok: result.status === "ok", text: setAvatarMessage(result) });
    if (result.status === "ok") setOpen(false);
    await reloadProfile();
  };

  return (
    <section className="card" aria-labelledby="avatar-title">
      <h2 id="avatar-title">아바타</h2>
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`notice ${message.ok ? "notice-success" : "notice-error"}`}>
          {message.text}
        </p>
      ) : null}
      {open ? (
        <>
          <div className="avatar-grid" role="radiogroup" aria-labelledby="avatar-title">
            {AVATAR_LOOKS.map((look) => (
              <button
                key={look.key}
                type="button"
                role="radio"
                aria-checked={picked === look.key}
                className="avatar-cell"
                onClick={() => setPicked(look.key)}
              >
                <Avatar avatarKey={look.key} size="md" title={look.label} />
                <span className="avatar-cell-check" aria-hidden="true">
                  <CheckIcon />
                </span>
              </button>
            ))}
          </div>
          <p className="muted small" role="status">
            고른 아바타: {AVATAR_LOOKS.find((l) => l.key === picked)?.label}
          </p>
          <button
            type="button"
            className="btn btn-brand btn-block btn-lg"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? "저장하는 중…" : "저장"}
          </button>
          <button type="button" className="btn btn-block" onClick={() => setOpen(false)}>
            취소
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-block btn-lg" onClick={start}>
          아바타 바꾸기
        </button>
      )}
    </section>
  );
}
