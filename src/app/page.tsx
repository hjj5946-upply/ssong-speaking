import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BoltIcon, CheckIcon, CrossIcon, FlameIcon, MicIcon } from "@/components/Icons";

export default function HomePage() {
  return (
    <main className="container">
      <header>
        <h1>쏭스피킹</h1>
        <p className="muted">친구와 함께 겨루며 영어 늘리기 · M0 뼈대</p>
      </header>

      <section className="card" aria-labelledby="theme-title">
        <h2 id="theme-title">화면 테마</h2>
        <ThemeToggle />
        <p className="muted small">기본값은 라이트예요. 시스템을 고르면 기기 설정을 따라가요.</p>
      </section>

      <section className="card" aria-labelledby="preview-title">
        <h2 id="preview-title">디자인 토큰 미리보기</h2>
        <div className="row">
          <span className="chip chip-streak">
            <FlameIcon /> 7일 연속
          </span>
          <span className="chip chip-brand">
            <BoltIcon /> 320 XP
          </span>
          <span className="chip chip-info">복습 12개</span>
        </div>
        <div>
          <div className="row row-between small muted">
            <span>오늘 목표</span>
            <span>18 / 30 XP</span>
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={30}
            aria-valuenow={18}
            aria-label="오늘 목표 진행도"
          >
            <span style={{ width: "60%" }} />
          </div>
        </div>
        <button type="button" className="btn btn-brand btn-block">
          오늘의 학습 시작
        </button>
        <div className="result result-correct">
          <CheckIcon /> 정답이에요
        </div>
        <div className="result result-wrong">
          <CrossIcon /> 다시 해 볼까요
        </div>
      </section>

      <section className="card" aria-labelledby="lab-title">
        <h2 id="lab-title">음성 실험실</h2>
        <p className="muted">
          갤럭시와 아이폰에서 영어 듣기·말하기 인식이 되는지 확인하는 M0 실험 페이지예요.
        </p>
        <Link href="/lab/speech/" className="btn btn-brand">
          <MicIcon /> 실험 시작
        </Link>
      </section>
    </main>
  );
}
