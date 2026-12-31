// 마감 알림을 받아 보여 준다. 화면이나 자료를 저장해 두지는 않는다(옛 화면이 남지 않게).
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // 내용을 읽지 못해도 알림은 보여 줘야 한다. 보여 주지 않으면 브라우저가 알림을 꺼 버린다
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "챙길 일이 있어요", {
      body: message.body || "눌러서 확인해 보세요",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      lang: "ko",
      tag: "deadline",
      renotify: true,
      data: { url: message.url || "/my" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/my", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      for (const open of windows) {
        try {
          await open.focus();
          await open.navigate(url);
          return;
        } catch {
          // 다른 창을 찾거나 새로 연다
        }
      }
      await self.clients.openWindow(url);
    }),
  );
});
