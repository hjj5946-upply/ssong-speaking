"use client";

import Link from "next/link";
import { BadgeIcon } from "@/components/BadgeIcon";
import { newBadgesLine, type BadgeKey } from "@/lib/badges/badges";
import { useNewBadges, type NewBadges } from "./api";

// 학습 결과 화면의 "새 배지" 한 줄. 마감 뒤 서버 동기화(ssong_sync_badges)를 한 번 부르고,
// 새 배지가 있으면 "새 배지: 이름" (여러 개면 최대 3개 + "외 N개") 을 보여 준다.
// 읽는 중·실패·새 배지 없음이면 아무것도 그리지 않는다(결과 화면의 다른 부분은 그대로).

/** 표시만 (테스트에서 상태별로 그려 본다) */
export function NewBadgesView({ result }: { result: NewBadges | null }) {
  if (result === null || result === "error") return null;
  const line = newBadgesLine(result);
  if (line === null) return null;
  const first = result[0] as BadgeKey;
  return (
    <p className="notice notice-success new-badges" role="status">
      <BadgeIcon badgeKey={first} size="sm" decorative />
      <span className="new-badges-text">{line}</span>
      <Link href="/me/#badges" className="text-btn">
        내 배지 보기
      </Link>
    </p>
  );
}

/** syncKey: 결과 화면을 구분하는 값(세션 id). 같은 키로는 한 번만 동기화한다 */
export function NewBadgesNotice({ syncKey }: { syncKey: string }) {
  const result = useNewBadges(syncKey);
  return <NewBadgesView result={result} />;
}
