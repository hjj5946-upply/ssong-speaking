import { Landing } from "@/features/auth/Landing";

// 메인(랜딩). 로그인 상태에 따라 온보딩/홈으로 보내는 분기는 클라이언트에서 한다.
export default function LandingPage() {
  return <Landing />;
}
