import { useEffect, useState } from 'react'
import { Home } from './screens/Home'
import { RoomPage } from './screens/RoomPage'

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

export default function App() {
  const hash = useHash()
  const m = hash.match(/^#\/s\/([A-Za-z0-9]{4,8})/)
  if (m) return <RoomPage key={m[1].toUpperCase()} code={m[1].toUpperCase()} />
  return <Home />
}
