import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { setStar } from './actions'
import { db } from './firebase'
import { messageOf } from './messages'
import {
  COL,
  type EdgeDoc,
  type NodeDoc,
  type PostDoc,
} from './schema'
import { useStarredTopics, type StarredTopic } from './useStarredTopics'

type FollowPageProps = {
  uid: string
}

type FeedEntry =
  | { kind: 'post'; id: string; createdAt: Timestamp | null; post: PostDoc }
  | { kind: 'edge'; id: string; createdAt: Timestamp | null; edge: EdgeDoc }

const EMPTY_RELATED_EDGES: Array<EdgeDoc & { id: string }> = []
const EMPTY_POSTS: Array<PostDoc & { id: string }> = []
const EMPTY_NODES: Record<string, NodeDoc | undefined> = {}

export default function FollowPage({ uid }: FollowPageProps) {
  const { topics, loading, error: topicsError } = useStarredTopics(uid)
  const [selectedKey, setSelectedKey] = useState('')
  const selected = topics.find((topic) => topicKey(topic) === selectedKey) ?? topics[0] ?? null
  const selectedType = selected?.targetType
  const selectedId = selected?.targetId
  const activeKey = selected ? topicKey(selected) : ''
  const [relatedState, setRelatedState] = useState<{
    key: string
    edges: Array<EdgeDoc & { id: string }>
  } | null>(null)
  const [postsState, setPostsState] = useState<{
    key: string
    posts: Array<PostDoc & { id: string }>
  } | null>(null)
  const [activityState, setActivityState] = useState<{
    key: string
    loaded: boolean
    error: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const relatedEdges = relatedState?.key === activeKey ? relatedState.edges : EMPTY_RELATED_EDGES
  const edgePostIds = useMemo(
    () => relatedEdges.filter((edge) => edge.kind === 'community').map((edge) => edge.id).sort(),
    [relatedEdges],
  )
  const postScope = `${activeKey}:${edgePostIds.join(',')}`
  const posts = postsState?.key === postScope ? postsState.posts : EMPTY_POSTS
  const activityLoaded = activityState?.key === activeKey && activityState.loaded
  const activityError = activityState?.key === activeKey ? activityState.error : ''

  useEffect(() => {
    if (!selectedType || !selectedId) return

    if (selectedType !== 'node') {
      return onSnapshot(
        query(collection(db, COL.posts), where('targetId', '==', selectedId)),
        (snapshot) => {
          setPostsState({
            key: activeKey,
            posts: snapshot.docs.map((d) => ({ ...(d.data() as PostDoc), id: d.id })),
          })
          setActivityState({ key: activeKey, loaded: true, error: '' })
        },
        (err) => {
          setActivityState({ key: activeKey, loaded: true, error: messageOf(err) })
        },
      )
    }

    return onSnapshot(
      query(collection(db, COL.edges), where('nodeIds', 'array-contains', selectedId)),
      (snapshot) => {
        setRelatedState({
          key: activeKey,
          edges: snapshot.docs.map((d) => ({ ...(d.data() as EdgeDoc), id: d.id })),
        })
        setActivityState({ key: activeKey, loaded: true, error: '' })
      },
      (err) => setActivityState({ key: activeKey, loaded: true, error: messageOf(err) }),
    )
  }, [selectedType, selectedId, activeKey])

  useEffect(() => {
    if (!selectedId || selectedType !== 'node') return
    let active = true
    const postLists = new Map<string, Array<PostDoc & { id: string }>>()
    const targetIds = [selectedId, ...edgePostIds]
    const chunks: string[][] = []
    for (let index = 0; index < targetIds.length; index += 30) {
      chunks.push(targetIds.slice(index, index + 30))
    }
    const unsubscribes = chunks.map((ids) => onSnapshot(
      query(collection(db, COL.posts), where('targetId', 'in', ids)),
      (snapshot) => {
        if (!active) return
        const allowed = new Set(ids)
        const next = snapshot.docs
          .map((d) => ({ ...(d.data() as PostDoc), id: d.id }))
          .filter((post) => allowed.has(post.targetId))
        for (const id of ids) {
          postLists.set(id, next.filter((post) => post.targetId === id))
        }
        setPostsState({ key: postScope, posts: [...postLists.values()].flat() })
        setActivityState({ key: activeKey, loaded: true, error: '' })
      },
      (err) => {
        if (active) {
          setActivityState({ key: activeKey, loaded: true, error: messageOf(err) })
        }
      },
    ))
    return () => {
      active = false
      unsubscribes.forEach((unsubscribe) => unsubscribe())
    }
  }, [selectedType, selectedId, activeKey, edgePostIds, postScope])

  const nameIds = [
    ...topics.flatMap((topic) => topic.edge ? [topic.edge.source, topic.edge.target] : []),
    ...(selectedType === 'edge' && selected?.edge
      ? [selected.edge.source, selected.edge.target]
      : selectedType === 'node'
        ? relatedEdges.flatMap((edge) => [edge.source, edge.target]).filter((id) => id !== selectedId)
        : []),
  ]
  const { names, error: namesError } = useNodeNames(
    nameIds,
  )

  const feed: FeedEntry[] = posts.map((post) => ({
      kind: 'post',
      id: post.id,
      createdAt: post.createdAt ?? null,
      post,
    }))
  const feedEdges = selectedType === 'node'
    ? relatedEdges.filter((edge) => edge.kind === 'community')
    : selected?.edge?.kind === 'community' ? [{ ...selected.edge, id: selected.targetId }] : []
  feed.push(...feedEdges.map((edge) => ({
      kind: 'edge' as const,
      id: edge.id,
      createdAt: edge.lastActivityAt ?? edge.createdAt ?? null,
      edge,
    })))
  feed.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))

  async function toggleStar(topic: StarredTopic) {
    setBusy(true)
    setActionError('')
    try {
      await setStar(db, uid, topic.targetType, topic.targetId, false)
    } catch (err) {
      setActionError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="follow-page" aria-labelledby="follow-title">
      <header className="follow-heading">
        <div>
          <p className="eyebrow">YOUR TOPICS</p>
          <h1 id="follow-title">Follow</h1>
          <p>Topics you star appear here, with the most recently active at the top.</p>
        </div>
      </header>
      {topicsError && <p className="auth-error" role="alert">{topicsError}</p>}
      {actionError && <p className="auth-error" role="alert">{actionError}</p>}
      {loading ? (
        <p role="status">Loading followed topics…</p>
      ) : topics.length === 0 ? (
        <p className="follow-empty">No followed topics yet. Star a node or connection in the map to track it here.</p>
      ) : (
        <div className="follow-layout">
          <nav className="follow-list" aria-label="Followed topics">
            {topics.map((topic) => (
              <button
                type="button"
                key={topicKey(topic)}
                className={topicKey(topic) === activeKey ? 'follow-item active' : 'follow-item'}
                aria-current={topicKey(topic) === activeKey ? 'true' : undefined}
                onClick={() => setSelectedKey(topicKey(topic))}
              >
                <span className="follow-item-type">{topic.targetType === 'node' ? 'TOPIC' : 'CONNECTION'}</span>
                <strong>{topic.edge
                  ? `${names[topic.edge.source] ?? topic.edge.source} ↔ ${names[topic.edge.target] ?? topic.edge.target}`
                  : topic.name}</strong>
                <span className="follow-item-activity">
                  {topic.lastActivityAt ? formatTime(topic.lastActivityAt) : 'No recent activity'}
                </span>
              </button>
            ))}
          </nav>
          {selected && (
            <article className="follow-detail">
              <div className="follow-detail-heading">
                <div>
                  <p className="eyebrow">{selected.targetType === 'node' ? 'FOLLOWED TOPIC' : 'FOLLOWED CONNECTION'}</p>
                  <h2>{selected.targetType === 'edge' && selected.edge
                    ? `${names[selected.edge.source] ?? selected.edge.source} ↔ ${names[selected.edge.target] ?? selected.edge.target}`
                    : selected.name}</h2>
                </div>
                <button type="button" className="small-button" disabled={busy} onClick={() => void toggleStar(selected)}>
                  {busy ? 'Unfollowing…' : 'Unfollow'}
                </button>
              </div>
              {selected.targetType === 'node' && selected.node ? (
                <>
                  <p className="detail-tags">{selected.node.tags.join(' · ')}</p>
                  {selected.node.summary && <p>{selected.node.summary}</p>}
                  <p className="detail-links">
                    {selected.node.wikiUrl && <a href={selected.node.wikiUrl} target="_blank" rel="noreferrer">Wikipedia</a>}
                    <a href={`https://www.wikidata.org/wiki/${selected.targetId}`} target="_blank" rel="noreferrer">Wikidata</a>
                  </p>
                  <section>
                    <h3>Related nodes</h3>
                    {relatedEdges.length === 0 ? <p>No related nodes yet.</p> : (
                      <ul className="link-list">
                        {relatedEdges.map((edge) => {
                          const relatedId = edge.source === selected.targetId ? edge.target : edge.source
                          return <li key={edge.id}>{names[relatedId] ?? relatedId} · {edge.type ?? edge.relation ?? edge.kind}</li>
                        })}
                      </ul>
                    )}
                  </section>
                </>
              ) : selected.targetType === 'edge' && selected.edge ? (
                <>
                  <p>
                    {selected.edge.kind === 'community'
                      ? `Community ${selected.edge.type ?? 'connection'} · score ${selected.edge.score}`
                      : `From ${selected.edge.kind}${selected.edge.relation ? ` · ${selected.edge.relation}` : ''}`}
                  </p>
                  <section>
                    <h3>Related nodes</h3>
                    <ul className="link-list">
                      {[selected.edge.source, selected.edge.target].map((id) => (
                        <li key={id}>{names[id] ?? id}</li>
                      ))}
                    </ul>
                  </section>
                </>
              ) : (
                <p>This followed item is no longer available.</p>
              )}
              {namesError && <p className="auth-error" role="alert">{namesError}</p>}
              <section className="follow-feed">
                <h3>Recent activity</h3>
                {activityError && <p className="auth-error" role="alert">{activityError}</p>}
                {!activityLoaded ? <p role="status">Loading activity…</p> : feed.length === 0 ? (
                  <p>No posts or community connections yet.</p>
                ) : (
                  <ul className="post-list">
                    {feed.map((entry) => entry.kind === 'post' ? (
                      <li key={`post:${entry.id}`} className="post">
                        <p className="post-meta"><strong>{entry.post.pseudonym}</strong> · {formatTime(entry.createdAt)}</p>
                        <p className="post-body">{entry.post.body}</p>
                      </li>
                    ) : (
                      <li key={`edge:${entry.id}`} className="post">
                        <p className="post-meta">
                          <strong>New {entry.edge.type ?? 'community'} connection</strong> · {formatTime(entry.createdAt)}
                        </p>
                        <p className="post-body">
                          {names[entry.edge.source] ?? entry.edge.source} ↔ {names[entry.edge.target] ?? entry.edge.target}
                        </p>
                        <p>Score {entry.edge.score}{entry.edge.promoted ? ' · promoted' : ''}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </article>
          )}
        </div>
      )}
    </section>
  )
}

function useNodeNames(ids: string[]) {
  const signature = [...new Set(ids)].sort().join('|')
  const [snapshot, setSnapshot] = useState<{
    signature: string
    nodes: Record<string, NodeDoc | undefined>
    error: string
  } | null>(null)

  useEffect(() => {
    const uniqueIds = signature ? signature.split('|') : []
    if (uniqueIds.length === 0) return
    let active = true
    const nodes: Record<string, NodeDoc | undefined> = {}
    const unsubscribes = uniqueIds.map((id) => onSnapshot(
      doc(db, COL.nodes, id),
      (snapshot) => {
        if (!active) return
        nodes[id] = snapshot.exists() ? snapshot.data() as NodeDoc : undefined
        setSnapshot({ signature, nodes: { ...nodes }, error: '' })
      },
      (err) => {
        if (active) setSnapshot((current) => ({
          signature,
          nodes: current?.signature === signature ? current.nodes : {},
          error: messageOf(err),
        }))
      },
    ))
    return () => {
      active = false
      unsubscribes.forEach((unsubscribe) => unsubscribe())
    }
  }, [signature])

  const nodes = snapshot?.signature === signature ? snapshot.nodes : EMPTY_NODES
  const error = snapshot?.signature === signature ? snapshot.error : ''
  return useMemo(
    () => ({
      names: Object.fromEntries(Object.entries(nodes).map(([id, node]) => [id, node?.name])),
      error,
    }),
    [nodes, error],
  )
}

function topicKey(topic: Pick<StarredTopic, 'targetType' | 'targetId'>) {
  return `${topic.targetType}:${topic.targetId}`
}

function formatTime(timestamp: Timestamp | null) {
  if (!timestamp) return 'Just now'
  return timestamp.toDate().toLocaleString()
}
