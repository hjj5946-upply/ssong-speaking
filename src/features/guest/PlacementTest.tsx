"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PLACEMENT_BANKS } from "@content/placement";
import { LoadingScreen } from "@/features/auth/components";
import { LEVEL_OPTIONS, levelLabel, type LangId, type Level } from "@/lib/onboarding/options";
import {
  buildChoices,
  pickQuestion,
  validatePlacementBank,
  type PlacementBank,
  type PlacementQuestion,
} from "@/lib/placement/questions";
import { createStaircase, type PlacementAnswer } from "@/lib/placement/staircase";
import { defaultRng } from "@/lib/random";
import { GUEST_ROUTES } from "./routes";
import { StepLayout } from "./StepLayout";
import { updateGuestState } from "./storage";
import { useGuestGate } from "./useGuestGate";

// 알고리즘 교체 지점: PlacementAlgorithm 을 구현한 다른 것으로 바꾸면 된다
const algorithm = createStaircase();

function loadBank(lang: LangId): PlacementBank | null {
  const raw = PLACEMENT_BANKS[lang];
  if (!raw) return null;
  const errors = validatePlacementBank(raw);
  if (errors.length > 0) {
    if (process.env.NODE_ENV === "development") console.warn("레벨 테스트 문항 형식 오류", errors);
    return null;
  }
  return raw as PlacementBank;
}

type Current = { question: PlacementQuestion; choices: string[] };

type TestState =
  | { kind: "asking"; history: PlacementAnswer[]; usedIds: string[]; current: Current }
  | { kind: "done"; result: Level };

function nextState(bank: PlacementBank, history: PlacementAnswer[], usedIds: string[]): TestState {
  const level = algorithm.nextLevel(history);
  if (level === null) return { kind: "done", result: algorithm.result(history) };
  const question = pickQuestion(bank, level, new Set(usedIds), defaultRng);
  // 형식 검사를 통과한 풀에는 모든 레벨 문항이 있으므로 여기 오지 않는다
  if (!question) return { kind: "done", result: algorithm.result(history) };
  return {
    kind: "asking",
    history,
    usedIds: [...usedIds, question.id],
    current: { question, choices: buildChoices(bank, question, defaultRng) },
  };
}

const skipLink = (
  <Link href={GUEST_ROUTES.level} className="text-btn">
    건너뛰기
  </Link>
);

export function PlacementTest() {
  const gate = useGuestGate("level");
  if (!gate.ready) return <LoadingScreen />;
  const bank = gate.guest.lang ? loadBank(gate.guest.lang) : null;
  if (!bank) {
    return (
      <StepLayout
        progress={{ current: 0, total: algorithm.totalQuestions, label: "테스트 진행도", valueText: "준비 중" }}
        headerAction={skipLink}
        title="테스트를 준비하지 못했어요"
        description="수준 카드에서 직접 골라 주세요."
        footer={
          <Link href={GUEST_ROUTES.level} className="btn btn-brand btn-block btn-lg">
            수준 직접 고르기
          </Link>
        }
      >
        {null}
      </StepLayout>
    );
  }
  return <PlacementRunner bank={bank} />;
}

function PlacementRunner({ bank }: { bank: PlacementBank }) {
  const router = useRouter();
  const [state, setState] = useState<TestState>(() => nextState(bank, [], []));

  if (state.kind === "done") {
    const option = LEVEL_OPTIONS.find((o) => o.level === state.result);
    return (
      <StepLayout
        progress={{
          current: algorithm.totalQuestions,
          total: algorithm.totalQuestions,
          label: "테스트 진행도",
          valueText: "테스트 완료",
        }}
        title="테스트 끝!"
        description="결과는 추천일 뿐이에요. 언제든 직접 바꿀 수 있어요."
        footer={
          <>
            <button
              type="button"
              className="btn btn-brand btn-block btn-lg"
              onClick={() => {
                updateGuestState({ level: state.result });
                router.push(GUEST_ROUTES.taste);
              }}
            >
              이 레벨로 시작
            </button>
            <Link href={GUEST_ROUTES.level} className="btn btn-block btn-lg">
              직접 고를래요
            </Link>
          </>
        }
      >
        <section className="card center recommend" aria-live="polite">
          <p className="muted">추천 레벨</p>
          <p className="recommend-level">{levelLabel(state.result)}</p>
          {option ? <p>{option.body}</p> : null}
        </section>
      </StepLayout>
    );
  }

  const answered = state.history.length;
  const { question, choices } = state.current;

  const answer = (correct: boolean) => {
    const history = [...state.history, { level: question.level, correct }];
    setState(nextState(bank, history, state.usedIds));
  };

  return (
    <StepLayout
      progress={{
        current: answered,
        total: algorithm.totalQuestions,
        label: "테스트 진행도",
        valueText: `${algorithm.totalQuestions}문항 중 ${answered}문항 완료`,
      }}
      headerAction={skipLink}
      title="이 단어의 뜻은?"
      description={`${answered + 1} / ${algorithm.totalQuestions}`}
      footer={
        <button type="button" className="btn btn-block btn-lg" onClick={() => answer(false)}>
          모르겠어요
        </button>
      }
    >
      <p className="quiz-word" lang="en">
        {question.word}
      </p>
      {/* key 로 문항마다 버튼을 새로 만들어 이전 포커스·눌림 상태가 남지 않게 한다 */}
      <div className="choice-list" key={question.id + answered}>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            className="choice"
            onClick={() => answer(choice === question.meaning)}
          >
            {choice}
          </button>
        ))}
      </div>
    </StepLayout>
  );
}
