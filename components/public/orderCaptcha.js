const sitekey = process.env.NEXT_PUBLIC_ORDER_CAPTCHA_KEY?.trim()
let loading
const failure = () => new Error('Проверка не завершена. Попробуйте отправить заявку ещё раз.')

function loadCaptcha() {
  if (window.smartCaptcha) return Promise.resolve(window.smartCaptcha)
  if (loading) return loading
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timer)
      script.remove()
      delete window.aqOrderCaptchaReady
      loading = null
      reject(failure())
    }
    const timer = setTimeout(fail, 12000)
    window.aqOrderCaptchaReady = () => {
      clearTimeout(timer)
      delete window.aqOrderCaptchaReady
      resolve(window.smartCaptcha)
    }
    script.onerror = fail
    script.src = 'https://smartcaptcha.cloud.yandex.ru/captcha.js?render=onload&onload=aqOrderCaptchaReady'
    document.head.appendChild(script)
  })
  return loading
}

export async function orderCaptcha(container) {
  if (!sitekey) return undefined
  const api = await loadCaptcha()
  if (!container?.isConnected || !api) throw failure()
  let id, timeout, closed
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => reject(failure())
      timeout = setTimeout(fail, 120000)
      id = api.render(container, {
        sitekey, invisible: true, hl: 'ru',
        callback: token => token ? resolve(token) : fail(),
      })
      api.subscribe(id, 'network-error', fail)
      api.subscribe(id, 'javascript-error', fail)
      api.subscribe(id, 'challenge-hidden', () => {
        // При успехе окно тоже закрывается, ждём событие с токеном.
        clearTimeout(closed)
        closed = setTimeout(fail, 1000)
      })
      api.execute(id)
    })
  } finally {
    clearTimeout(timeout)
    clearTimeout(closed)
    if (id != null) api.destroy(id)
  }
}
