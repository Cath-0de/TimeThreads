import { collection, doc, onSnapshot, type Timestamp } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { db } from './firebase'
import { messageOf } from './messages'
import { COL, type EdgeDoc, type NodeDoc, type StarDoc } from './schema'

export type StarredTopic = StarDoc & {
  id: string
  name: string
  lastActivityAt: Timestamp | null
  node: NodeDoc | null
  edge: EdgeDoc | null
}

const EMPTY_STARS: Array<StarDoc & { id: string }> = []
const EMPTY_KEYS: string[] = []
const EMPTY_TARGETS: Record<string, NodeDoc | EdgeDoc | undefined> = {}

export function useStarredTopics(uid: string) {
  const [starState, setStarState] = useState<{
    uid: string
    stars: Array<StarDoc & { id: string }>
  } | null>(null)
  const [targetState, setTargetState] = useState<{
    uid: string
    targets: Record<string, NodeDoc | EdgeDoc | undefined>
    loaded: string[]
  } | null>(null)
  const [errorState, setErrorState] = useState<{ uid: string; error: string } | null>(null)
  const stars = starState?.uid === uid ? starState.stars : EMPTY_STARS
  const targets = targetState?.uid === uid ? targetState.targets : EMPTY_TARGETS
  const loadedTargets = targetState?.uid === uid ? targetState.loaded : EMPTY_KEYS

  useEffect(() => {
    return onSnapshot(
      collection(db, COL.users, uid, COL.stars),
      (snapshot) => {
        setStarState({
          uid,
          stars: snapshot.docs.map((d) => ({ ...(d.data() as StarDoc), id: d.id })),
        })
      },
      (err) => {
        setStarState({ uid, stars: [] })
        setErrorState({ uid, error: messageOf(err) })
      },
    )
  }, [uid])

  useEffect(() => {
    if (stars.length === 0) return

    let active = true
    const unsubscribes = stars.map((star) => {
      const key = `${star.targetType}:${star.targetId}`
      const targetCollection = star.targetType === 'node' ? COL.nodes : COL.edges
      return onSnapshot(
        doc(db, targetCollection, star.targetId),
        (snapshot) => {
          if (!active) return
          setTargetState((current) => {
            const targets = current?.uid === uid ? current.targets : {}
            const loaded = current?.uid === uid ? current.loaded : []
            return {
              uid,
              targets: {
                ...targets,
                [key]: snapshot.exists() ? snapshot.data() as NodeDoc | EdgeDoc : undefined,
              },
              loaded: loaded.includes(key) ? loaded : [...loaded, key],
            }
          })
        },
        (err) => {
          if (!active) return
          setTargetState((current) => {
            const targets = current?.uid === uid ? current.targets : {}
            const loaded = current?.uid === uid ? current.loaded : []
            return {
              uid,
              targets: { ...targets, [key]: undefined },
              loaded: loaded.includes(key) ? loaded : [...loaded, key],
            }
          })
          setErrorState({ uid, error: messageOf(err) })
        },
      )
    })

    return () => {
      active = false
      unsubscribes.forEach((unsubscribe) => unsubscribe())
    }
  }, [stars, uid])

  const topics = useMemo(() => stars.map((star): StarredTopic => {
    const data = targets[`${star.targetType}:${star.targetId}`]
    const node = star.targetType === 'node' ? data as NodeDoc | undefined : undefined
    const edge = star.targetType === 'edge' ? data as EdgeDoc | undefined : undefined
    return {
      ...star,
      name: node?.name ?? (edge ? `${edge.source} → ${edge.target}` : star.targetId),
      lastActivityAt: (node ?? edge)?.lastActivityAt ?? null,
      node: node ?? null,
      edge: edge ?? null,
    }
  }).sort((a, b) => {
    const activityDifference = (b.lastActivityAt?.toMillis() ?? 0) - (a.lastActivityAt?.toMillis() ?? 0)
    return activityDifference || (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)
  }), [stars, targets])

  return {
    topics,
    loading: starState?.uid !== uid || stars.some((star) => !loadedTargets.includes(`${star.targetType}:${star.targetId}`)),
    error: errorState?.uid === uid ? errorState.error : '',
  }
}
