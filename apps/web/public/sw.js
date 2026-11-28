/* Service worker do PWA do operador: só notificações push (sem cache offline: valor lançado precisa chegar ao servidor). */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data ? event.data.json() : {} } catch { /* corpo não-JSON */ }
  event.waitUntil(
    self.registration.showNotification(d.titulo || 'Hora de lançar os custos', {
      body: d.corpo || 'Há custos do mês anterior para lançar.',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: d.tag || 'lembrete-lancamento',
      data: { url: d.url || '/lancar' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/lancar'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
      for (const c of lista) if ('focus' in c) { c.navigate(url); return c.focus() }
      return self.clients.openWindow(url)
    }),
  )
})
