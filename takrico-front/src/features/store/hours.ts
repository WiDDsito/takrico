export const defaultOpening = '20:00'
export const defaultClosing = '03:00'
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export function isOpenInLima(opens = defaultOpening, closes = defaultClosing, now = new Date()) {
  const time = clock.format(now)
  return opens > closes ? time >= opens || time < closes : time >= opens && time < closes
}
export function displayHour(time: string) {
  const [hour, minutes] = time.split(':')
  return (Number(hour) % 12 || 12) + ':' + minutes + (Number(hour) < 12 ? ' a. m.' : ' p. m.')
}
