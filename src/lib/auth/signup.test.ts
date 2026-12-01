import { describe, expect, it } from "vitest";
import {
  isRedeemResult,
  isRegisterResult,
  normalizeNickname,
  normalizeInviteCode,
  suggestNickname,
  validateInviteCode,
  validateNickname,
} from "./signup";

describe("validateNickname", () => {
  it("한글·영문·숫자·밑줄 2~12자는 통과", () => {
    expect(validateNickname("쏭이")).toBeNull();
    expect(validateNickname("song_99")).toBeNull();
    expect(validateNickname("가나다라마바사아자차카타")).toBeNull(); // 12자
    expect(validateNickname("  쏭이  ")).toBeNull(); // 앞뒤 공백은 제거 후 검사
  });

  it("빈 값", () => {
    expect(validateNickname("")).toBe("required");
    expect(validateNickname("   ")).toBe("required");
  });

  it("길이", () => {
    expect(validateNickname("쏭")).toBe("too_short");
    expect(validateNickname("가나다라마바사아자차카타파")).toBe("too_long"); // 13자
  });

  it("허용되지 않는 글자", () => {
    expect(validateNickname("쏭 이")).toBe("invalid_chars"); // 가운데 공백
    expect(validateNickname("song!")).toBe("invalid_chars");
    expect(validateNickname("ㅋㅋㅋ")).toBe("invalid_chars"); // 자모만은 불가
    expect(validateNickname("😀😀")).toBe("invalid_chars");
  });
});

describe("normalizeInviteCode", () => {
  it("공백 제거, 대문자, 하이픈 제거", () => {
    expect(normalizeInviteCode("  abcde-fghjk ")).toBe("ABCDEFGHJK");
    expect(normalizeInviteCode("AB-CD-EF")).toBe("ABCDEF");
    expect(normalizeInviteCode("")).toBe("");
  });
});

describe("validateInviteCode", () => {
  it("정규화 후 10자리 영문 대문자·숫자면 통과", () => {
    expect(validateInviteCode("abcde-fghjk")).toBeNull();
    expect(validateInviteCode("ABCDE23456")).toBeNull();
  });

  it("빈 값과 형식 오류", () => {
    expect(validateInviteCode(" - ")).toBe("required");
    expect(validateInviteCode("ABC")).toBe("invalid_format");
    expect(validateInviteCode("ABCDE 23456")).toBe("invalid_format");
    expect(validateInviteCode("가나다라마바사아자차")).toBe("invalid_format");
  });
});

describe("suggestNickname", () => {
  it("허용 글자만 남기고 12자로 자른다", () => {
    expect(suggestNickname("홍 길동!")).toBe("홍길동");
    expect(suggestNickname("abcdefghijklmnop")).toBe("abcdefghijkl");
    expect(suggestNickname(null)).toBe("");
  });
});

describe("isRedeemResult", () => {
  it("알려진 결과 코드만 인정", () => {
    expect(isRedeemResult("ok")).toBe(true);
    expect(isRedeemResult("code_used")).toBe(true);
    expect(isRedeemResult("weird")).toBe(false);
    expect(isRedeemResult(null)).toBe(false);
  });
});

describe("isRegisterResult (자유 가입)", () => {
  it("ssong_register 결과 코드만 인정, 초대 코드 결과는 제외", () => {
    for (const code of ["ok", "not_authenticated", "already_registered", "invalid_nickname", "nickname_taken"]) {
      expect(isRegisterResult(code)).toBe(true);
    }
    expect(isRegisterResult("invalid_code")).toBe(false);
    expect(isRegisterResult("code_used")).toBe(false);
    expect(isRegisterResult(undefined)).toBe(false);
  });
});

describe("자유 가입 흐름의 닉네임 처리", () => {
  it("카카오 닉네임 기본값은 정리 후 그대로 검증을 통과한다", () => {
    const suggested = suggestNickname("  쏭 스피킹! ");
    expect(suggested).toBe("쏭스피킹");
    expect(validateNickname(suggested)).toBeNull();
    expect(normalizeNickname(`  ${suggested}  `)).toBe("쏭스피킹");
  });

  it("기본값이 비거나 너무 짧으면 검증에서 걸러진다", () => {
    expect(validateNickname(suggestNickname("!!!"))).toBe("required");
    expect(validateNickname(suggestNickname("쏭"))).toBe("too_short");
  });
});
