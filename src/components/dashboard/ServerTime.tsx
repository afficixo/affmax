'use client'

import { useEffect, useState } from 'react'
import { SERVER_TIME_ZONE } from '@/lib/server-time'

export default function ServerTime() {
  const [time, setTime] = useState('--:--:--')

  useEffect(() => {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: SERVER_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    const updateTime = () => setTime(formatter.format(new Date()))
    updateTime()
    const intervalId = window.setInterval(updateTime, 1000)
    return () => window.clearInterval(intervalId)
  }, [])

  return <p>Server time: <time>{time}</time></p>
}
