export const SERVER_TIME_ZONE = 'America/New_York'

type ServerTimeParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const serverTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: SERVER_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function getServerTimeParts(date: Date): ServerTimeParts {
  const parts = serverTimeFormatter.formatToParts(date)
  const readPart = (type: keyof ServerTimeParts) => {
    const value = parts.find((part) => part.type === type)?.value
    if (value === undefined) throw new Error(`Missing ${type} in server time`)
    return Number(value)
  }

  return {
    year: readPart('year'),
    month: readPart('month'),
    day: readPart('day'),
    hour: readPart('hour'),
    minute: readPart('minute'),
    second: readPart('second'),
  }
}

function parseServerDateKey(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) throw new RangeError(`Invalid server date: ${value}`)

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const calendarDate = new Date(Date.UTC(year, month - 1, day))
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() + 1 !== month ||
    calendarDate.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid server date: ${value}`)
  }

  return { year, month, day }
}

function formatServerDateKey(year: number, month: number, day: number) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function serverDateStart(year: number, month: number, day: number) {
  const wallTimeAsUtc = Date.UTC(year, month - 1, day)
  const offsetParts = getServerTimeParts(new Date(wallTimeAsUtc))
  const localTimeAsUtc = Date.UTC(
    offsetParts.year,
    offsetParts.month - 1,
    offsetParts.day,
    offsetParts.hour,
    offsetParts.minute,
    offsetParts.second,
  )
  return new Date(wallTimeAsUtc - (localTimeAsUtc - wallTimeAsUtc))
}

export function getServerDateKey(date = new Date()) {
  const { year, month, day } = getServerTimeParts(date)
  return formatServerDateKey(year, month, day)
}

export function getServerHour(date: Date) {
  return getServerTimeParts(date).hour
}

export function startOfServerDay(date = new Date()) {
  const { year, month, day } = getServerTimeParts(date)
  return serverDateStart(year, month, day)
}

export function startOfServerMonth(date = new Date()) {
  const { year, month } = getServerTimeParts(date)
  return serverDateStart(year, month, 1)
}

export function serverDateStartFromKey(value: string) {
  const { year, month, day } = parseServerDateKey(value)
  return serverDateStart(year, month, day)
}

export function addServerDays(value: string, days: number) {
  if (!Number.isInteger(days)) throw new RangeError(`Invalid server day offset: ${days}`)
  const { year, month, day } = parseServerDateKey(value)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return formatServerDateKey(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  )
}
