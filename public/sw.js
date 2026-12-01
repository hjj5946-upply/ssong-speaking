// 홈 화면 설치 가능성을 위한 최소 service worker.
// 오프라인 캐싱은 하지 않는다 (옛 캐시 때문에 배포가 반영되지 않는 문제를 피하기 위해). M1 이후 검토.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// 요청은 그대로 네트워크로 보낸다
self.addEventListener("fetch", () => {});
