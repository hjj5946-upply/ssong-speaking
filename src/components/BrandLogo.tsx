import Image from "next/image";
import { BASE_PATH } from "@/lib/basePath";

// 로고 이미지(병아리). 원본: public/images/ssong_logo.png → WebP 로 줄인 ssong_logo.webp (npm run icons)
// 화면에 보이는 로고는 전부 이 컴포넌트를 쓴다.
// public/images/symbol_logo.png 는 앱 아이콘(파비콘·iOS·PWA) 전용이라 화면에서는 쓰지 않는다.
const LOGO = { file: "ssong_logo.webp", width: 612, height: 667 };

type BrandLogoProps = {
  /** 화면에 그릴 높이(px). 가로는 원본 비율로 계산한다 */
  height: number;
  /** 글자 로고("쏭스피킹") 옆처럼 장식으로 쓸 때는 비워 둔다 */
  alt?: string;
  className?: string;
  priority?: boolean;
};

export function BrandLogo({ height, alt = "", className, priority }: BrandLogoProps) {
  return (
    <Image
      src={`${BASE_PATH}/images/${LOGO.file}`}
      alt={alt}
      width={Math.round((LOGO.width / LOGO.height) * height)}
      height={height}
      className={className}
      priority={priority}
      aria-hidden={alt === "" ? true : undefined}
    />
  );
}
