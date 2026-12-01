"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { OptionCard } from "@/components/OptionCard";
import { LoadingScreen } from "@/features/auth/components";
import {
  LANG_OPTIONS,
  LEVEL_OPTIONS,
  PURPOSE_OPTIONS,
  levelLabel,
  type LangId,
  type Level,
  type PurposeId,
} from "@/lib/onboarding/options";
import { FlagIcon } from "./Flags";
import { GUEST_ROUTES, STEP_COUNT, WELCOME_ROUTE, stepNumber } from "./routes";
import { StepLayout } from "./StepLayout";
import { updateGuestState } from "./storage";
import { useGuestGate } from "./useGuestGate";

export const PROGRESS_LABEL = "시작 준비 진행도";

export function progressOf(step: "lang" | "purpose" | "level" | "taste") {
  return { current: stepNumber(step), total: STEP_COUNT, label: PROGRESS_LABEL };
}

function NextButton({ href, enabled }: { href: string; enabled: boolean }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn btn-brand btn-block btn-lg"
      disabled={!enabled}
      onClick={() => router.push(href)}
    >
      다음
    </button>
  );
}

// 1단계: 배울 언어
export function LanguageStep() {
  const gate = useGuestGate("lang");
  if (!gate.ready) return <LoadingScreen />;
  const selected = gate.guest.lang;

  return (
    <StepLayout
      progress={progressOf("lang")}
      backHref={WELCOME_ROUTE}
      title="어떤 언어를 배울까요?"
      description="지금은 영어부터 열려 있어요."
      footer={<NextButton href={GUEST_ROUTES.purpose} enabled={selected !== null} />}
    >
      <div className="option-list" role="radiogroup" aria-label="배울 언어">
        {LANG_OPTIONS.map((option) => (
          <OptionCard
            key={option.id}
            selected={selected === option.id}
            disabled={!option.available}
            onSelect={() => updateGuestState({ lang: option.id as LangId })}
          >
            <FlagIcon lang={option.id} />
            <span className="option-card-text">
              <span className="option-card-title" lang={option.id}>
                {option.nativeName}
              </span>
              <span className="muted small">{option.koreanName}</span>
            </span>
            {option.available ? null : <span className="chip chip-muted">준비 중</span>}
          </OptionCard>
        ))}
      </div>
    </StepLayout>
  );
}

// 2단계: 학습 목적
export function PurposeStep() {
  const gate = useGuestGate("purpose");
  if (!gate.ready) return <LoadingScreen />;
  const selected = gate.guest.purpose;

  return (
    <StepLayout
      progress={progressOf("purpose")}
      backHref={GUEST_ROUTES.lang}
      title="무엇을 위해 배우나요?"
      description="하나만 골라 주세요. 나중에 바꿀 수 있어요."
      footer={<NextButton href={GUEST_ROUTES.level} enabled={selected !== null} />}
    >
      <div className="option-list" role="radiogroup" aria-label="학습 목적">
        {PURPOSE_OPTIONS.map((option) => (
          <OptionCard
            key={option.id}
            selected={selected === option.id}
            onSelect={() => updateGuestState({ purpose: option.id as PurposeId })}
          >
            <span className="option-card-text">
              <span className="option-card-title">{option.title}</span>
              <span className="muted small">{option.body}</span>
            </span>
          </OptionCard>
        ))}
      </div>
    </StepLayout>
  );
}

// 3단계: 수준 (직접 선택 또는 짧은 테스트)
export function LevelStep() {
  const gate = useGuestGate("level");
  if (!gate.ready) return <LoadingScreen />;
  const selected = gate.guest.level;

  return (
    <StepLayout
      progress={progressOf("level")}
      backHref={GUEST_ROUTES.purpose}
      title="지금 수준은 어느 정도예요?"
      description="가장 가까운 것을 골라 주세요. 언제든 바꿀 수 있어요."
      footer={
        <>
          <NextButton href={GUEST_ROUTES.taste} enabled={selected !== null} />
          <Link href={GUEST_ROUTES.test} className="btn btn-block btn-lg">
            잘 모르겠어요 (짧은 테스트)
          </Link>
        </>
      }
    >
      <div className="option-list" role="radiogroup" aria-label="수준">
        {LEVEL_OPTIONS.map((option) => (
          <OptionCard
            key={option.level}
            selected={selected === option.level}
            onSelect={() => updateGuestState({ level: option.level as Level })}
          >
            <span className="level-badge">{levelLabel(option.level)}</span>
            <span className="option-card-text">
              <span className="option-card-title">{option.body}</span>
            </span>
          </OptionCard>
        ))}
      </div>
    </StepLayout>
  );
}

