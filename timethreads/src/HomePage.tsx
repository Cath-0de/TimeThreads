import { collection, onSnapshot } from 'firebase/firestore'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import DetailPanel from './components/DetailPanel'
import GraphView, { type Selection } from './components/GraphView'
import { db } from './firebase'
import { loadGraph, localGraph, type Graph } from './graphData'
import { messageOf } from './messages'
import { COL } from './schema'
import { useStarredTopics } from './useStarredTopics'

type HomePageProps = {
  uid: string
  profileReady: boolean
}

export default function HomePage({ uid, profileReady }: HomePageProps) {
  const [graph, setGraph] = useState<Graph | null>(null)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<Selection>(null)
  const [mapMode, setMapMode] = useState<'explore' | 'personal'>('explore')
  const [historyIds, setHistoryIds] = useState<Set<string> | null>(null)
  const [historyError, setHistoryError] = useState('')
  const { topics, error: starsError } = useStarredTopics(uid)
  const starredNodes = useMemo(
    () => topics.filter((topic) => topic.targetType === 'node').map((topic) => topic.targetId),
    [topics],
  )
  const starredEdges = useMemo(
    () => topics.filter((topic) => topic.targetType === 'edge').map((topic) => topic.targetId),
    [topics],
  )
  const personalNodeIds = useMemo(() => {
    const ids = new Set(historyIds ?? [])
    for (const id of starredNodes) ids.add(id)
    if (graph) {
      for (const edgeId of starredEdges) {
        const edge = graph.edges.find((item) => item.id === edgeId)
        if (edge) {
          ids.add(edge.source)
          ids.add(edge.target)
        }
      }
    }
    return ids
  }, [graph, historyIds, starredEdges, starredNodes])
  const mapNodes = useMemo(
    () => graph
      ? mapMode === 'personal' ? graph.nodes.filter((node) => personalNodeIds.has(node.id)) : graph.nodes
      : [],
    [graph, mapMode, personalNodeIds],
  )
  const mapEdges = useMemo(
    () => graph
      ? mapMode === 'personal'
        ? graph.edges.filter((edge) => personalNodeIds.has(edge.source) && personalNodeIds.has(edge.target))
        : graph.edges
      : [],
    [graph, mapMode, personalNodeIds],
  )

  const refresh = useCallback(async () => {
    try {
      setGraph(await loadGraph(db))
    } catch (err) {
      setLoadError(messageOf(err))
      setGraph(localGraph())
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => onSnapshot(
    collection(db, COL.users, uid, COL.history),
    (snapshot) => {
      setHistoryIds(new Set(snapshot.docs.map((entry) => entry.id)))
      setHistoryError('')
    },
    (err) => setHistoryError(messageOf(err)),
  ), [uid])

  if (!graph) {
    return <p role="status">Loading the graph…</p>
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('search')).trim().toLowerCase()
    const match = mapNodes.find((n) => n.name.toLowerCase() === name)
      ?? mapNodes.find((n) => n.name.toLowerCase().includes(name))
    if (match) setSelected({ type: 'node', id: match.id })
  }

  const canWrite = graph.source === 'firestore' && profileReady

  return (
    <div className="explorer">
      <div className="explorer-toolbar">
        <form onSubmit={handleSearch} className="search-form">
          <input name="search" list="node-names" placeholder="Search people and events…" aria-label="Search" />
          <button type="submit" className="small-button">Find</button>
        </form>
        <p>
          {mapNodes.length} nodes · {mapEdges.length} connections · gold outlines mark followed topics
        </p>
      </div>

      {graph.source === 'local' && (
        <p className="notice" role="status">
          Showing sample data from the repo because the database has no nodes yet
          {loadError ? ` (${loadError})` : ''}. Posting, following and voting turn on once
          someone runs <code>scripts/upload_graph.py</code>.
        </p>
      )}
      {graph.source === 'firestore' && !profileReady && (
        <p className="notice" role="status">
          Your pseudonym isn't set up yet, so you can browse but not post. See the Profile page.
        </p>
      )}
      {starsError && <p className="auth-error" role="alert">Could not load followed topics: {starsError}</p>}
      {historyError && <p className="auth-error" role="alert">Could not load personal history: {historyError}</p>}

      <datalist id="node-names">
        {mapNodes.map((n) => <option key={n.id} value={n.name} />)}
      </datalist>

      <div className="explorer-body">
        <div className="map-panel">
          <div className="map-switcher" role="group" aria-label="Map view">
            <button
              type="button"
              aria-pressed={mapMode === 'explore'}
              className={mapMode === 'explore' ? 'map-mode active' : 'map-mode'}
              onClick={() => {
                setMapMode('explore')
                setSelected(null)
              }}
            >
              Explore
            </button>
            <button
              type="button"
              aria-pressed={mapMode === 'personal'}
              className={mapMode === 'personal' ? 'map-mode active' : 'map-mode'}
              onClick={() => {
                setMapMode('personal')
                setSelected(null)
              }}
            >
              Personal
            </button>
          </div>
          {mapMode === 'personal' && mapNodes.length === 0 && (
            <p className="personal-map-empty">Visit topics in Explore or follow them to build your Personal map.</p>
          )}
          <GraphView
            nodes={mapNodes}
            edges={mapEdges}
            selected={selected}
            onSelect={setSelected}
            starredNodes={starredNodes}
            starredEdges={starredEdges}
          />
        </div>
        {selected ? (
          <DetailPanel
            graph={graph}
            selected={selected}
            uid={uid}
            canWrite={canWrite}
            starredNodes={starredNodes}
            starredEdges={starredEdges}
            onSelect={setSelected}
            onGraphChanged={refresh}
          />
        ) : (
          <aside className="detail-panel">
            <h2>{mapMode === 'personal' ? 'Your Personal map' : 'Explore history'}</h2>
            <p>Click a node to read about it, or a line to see how two things are connected.</p>
          </aside>
        )}
      </div>
    </div>
  )
}
