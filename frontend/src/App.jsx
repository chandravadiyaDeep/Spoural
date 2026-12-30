import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowLeft, CalendarDays, ChevronRight, CircleDot,
  Flame, MessageCircle, Moon, Radio, Send, ShieldCheck, Sun,
  Trophy, Zap, RefreshCw, AlertCircle
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase.js";

// Convert database rows into the display model used by the match cards.
function fromDatabase(row) {
  return {
    id: row.id,
    sourceId: row.source_id,
    sport: row.sport || "Other",
    category: row.category || "",
    competition: row.competition || "Campus Championship",
    teamA: row.team_a,
    teamB: row.team_b,
    scoreA: row.score_a,
    scoreB: row.score_b,
    status: row.status,
    phase: row.phase || row.headline || "",
    result: row.result_text || "",
    scheduledAt: row.scheduled_at,
    stale: row.is_stale,
    updatedAt: row.last_synced_at
  };
}

async function ensureAnonymousUser() {
  // A Supabase anonymous Auth account lets students participate without a sign-up form.
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (sessionData.session?.user) return sessionData.session.user;

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    throw new Error(
      error.message.toLowerCase().includes("anonymous")
        ? "Anonymous sign-in is disabled. Enable it in Supabase → Authentication → Sign In / Providers → Anonymous."
        : error.message
    );
  }
  return data.user;
}

function MatchCard({ match, onOpen }) {
  return (
    <button className="match-card" onClick={() => onOpen(match)} aria-label={`Open ${match.sport}: ${match.teamA} versus ${match.teamB}`}>
      <div className="match-meta">
        <span>{match.sport}{match.category ? ` · ${match.category}` : ""}</span>
        <span className={`status status-${match.status}`}>{match.status === "live" ? <><i /> LIVE</> : match.status.toUpperCase()}</span>
      </div>
      <div className="team-line"><span>{match.teamA}</span><strong>{match.status === "upcoming" ? "—" : (match.scoreA ?? 0)}</strong></div>
      <div className="team-line"><span>{match.teamB}</span><strong>{match.status === "upcoming" ? "—" : (match.scoreB ?? 0)}</strong></div>
      <div className="match-foot">
        <span>{match.result || match.phase || (match.stale ? "Waiting for source update" : "Match details")}</span>
        <span className="open-link">Match centre <ChevronRight size={14} /></span>
      </div>
    </button>
  );
}

function MatchCenter({ match, onBack, onError }) {
  const [choice, setChoice] = useState("");
  const [savingPrediction, setSavingPrediction] = useState(false);
  const [predictionMessage, setPredictionMessage] = useState("");
  const [comment, setComment] = useState("");
  const [nickname, setNickname] = useState("Campus fan");
  const [comments, setComments] = useState([]);
  const [reactions, setReactions] = useState({ "🔥": 0, "👏": 0, "💪": 0, "❤️": 0, "😂": 0 });
  const [busyReaction, setBusyReaction] = useState("");
  const [loadingSocial, setLoadingSocial] = useState(true);
  const [sendingComment, setSendingComment] = useState(false);

  const loadSocial = useCallback(async () => {
    if (!supabase || String(match.id).startsWith("demo-")) {
      setLoadingSocial(false);
      return;
    }
    setLoadingSocial(true);
    const [reactionResult, commentResult] = await Promise.all([
      supabase.from("reactions").select("emoji").eq("match_id", match.id),
      supabase.from("comments").select("id,nickname,message,created_at").eq("match_id", match.id).eq("is_hidden", false).order("created_at", { ascending: true }).limit(100)
    ]);
    if (reactionResult.error) onError(reactionResult.error.message);
    else {
      const counts = { "🔥": 0, "👏": 0, "💪": 0, "❤️": 0, "😂": 0 };
      for (const row of reactionResult.data || []) counts[row.emoji] = (counts[row.emoji] || 0) + 1;
      setReactions(counts);
    }
    if (commentResult.error) onError(commentResult.error.message);
    else setComments(commentResult.data || []);
    setLoadingSocial(false);
  }, [match.id, onError]);

  useEffect(() => {
    loadSocial();
    if (!supabase || String(match.id).startsWith("demo-")) return undefined;
    const channel = supabase.channel(`match-social-${match.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "comments", filter: `match_id=eq.${match.id}` }, loadSocial)
      .on("postgres_changes", { event: "*", schema: "public", table: "reactions", filter: `match_id=eq.${match.id}` }, loadSocial)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [match.id, loadSocial]);

  async function submitPrediction() {
    if (!choice || !supabase || String(match.id).startsWith("demo-")) return;
    setSavingPrediction(true);
    setPredictionMessage("");
    try {
      const user = await ensureAnonymousUser();
      const { error } = await supabase.from("predictions").upsert({
        match_id: match.id,
        user_id: user.id,
        predicted_outcome: choice
      }, { onConflict: "match_id,user_id" });
      if (error) throw error;
      setPredictionMessage("Your prediction is saved!");
    } catch (error) {
      setPredictionMessage(error.message || "Could not save your prediction.");
    } finally {
      setSavingPrediction(false);
    }
  }

  async function sendReaction(emoji) {
    if (!supabase || String(match.id).startsWith("demo-")) return;
    setBusyReaction(emoji);
    try {
      const user = await ensureAnonymousUser();
      const { error } = await supabase.from("reactions").insert({
        match_id: match.id, user_id: user.id, emoji
      });
      if (error && error.code !== "23505") throw error;
      await loadSocial();
    } catch (error) {
      onError(error.message || "Could not send reaction.");
    } finally {
      setBusyReaction("");
    }
  }

  async function submitComment(event) {
    event.preventDefault();
    const clean = comment.trim();
    const cleanName = nickname.trim();
    if (!clean || !cleanName || !supabase || String(match.id).startsWith("demo-")) return;
    setSendingComment(true);
    try {
      const user = await ensureAnonymousUser();
      const { error } = await supabase.from("comments").insert({
        match_id: match.id, user_id: user.id,
        nickname: cleanName.slice(0, 24), message: clean.slice(0, 400)
      });
      if (error) throw error;
      setComment("");
      await loadSocial();
    } catch (error) {
      onError(error.message || "Could not post comment.");
    } finally {
      setSendingComment(false);
    }
  }

  const isDemo = String(match.id).startsWith("demo-");
  const predictionsOpen = match.status === "upcoming";
  const choices = [match.teamA, match.teamB, ...(match.sport.toLowerCase().includes("football") ? ["Draw"] : [])];

  return (
    <main className="page match-page">
      <button className="back-button" onClick={onBack}><ArrowLeft size={15} /> All matches</button>
      <div className="match-heading">
        <span className="eyebrow">{match.competition} · {match.sport}{match.category ? ` (${match.category})` : ""}</span>
        <h1>{match.teamA} <span>vs</span> {match.teamB}</h1>
        <span className={`status status-${match.status}`}>{match.status === "live" ? <><i /> LIVE NOW</> : match.status.toUpperCase()}</span>
      </div>

      <section className="score-panel">
        <div className="score-team"><span>{match.teamA}</span><strong>{match.status === "upcoming" ? "—" : (match.scoreA ?? 0)}</strong></div>
        <div className="score-divider">:</div>
        <div className="score-team"><span>{match.teamB}</span><strong>{match.status === "upcoming" ? "—" : (match.scoreB ?? 0)}</strong></div>
        <p>{match.phase || (match.status === "live" ? "Live score" : match.status === "finished" ? "Full time" : "Scheduled match")}{match.stale ? " · Source has not refreshed recently" : ""}</p>
      </section>

      <section className="panel">
        <div className="section-title"><div><Trophy size={17} /><h2>Predict the winner</h2></div><span className="tiny-note">{predictionsOpen ? "Closes when match starts" : "Predictions closed"}</span></div>
        {isDemo ? <p className="muted">Live predictions will be available when this match is imported into the database.</p> : !predictionsOpen ? <p className="muted">Predictions are closed once a match starts.</p> : (
          <>
            <div className="prediction-options">
              {choices.map((item) => <button key={item} className={`choice ${choice === item ? "selected" : ""}`} onClick={() => { setChoice(item); setPredictionMessage(""); }}>{item}</button>)}
            </div>
            <button className="primary-button" disabled={!choice || savingPrediction} onClick={submitPrediction}>{savingPrediction ? "Saving..." : "Submit prediction"}</button>
            {predictionMessage && <p className="tiny-note" role="status">{predictionMessage}</p>}
            <p className="tiny-note">One prediction per anonymous campus account. You can change it before kickoff.</p>
          </>
        )}
      </section>

      <section className="panel">
        <div className="section-title"><div><Zap size={17} /><h2>Live reactions</h2></div><span className="tiny-note">Tap to react</span></div>
        <div className="reaction-row">
          {Object.entries(reactions).map(([emoji, count]) => (
            <button className="reaction" key={emoji} disabled={Boolean(busyReaction) || isDemo} onClick={() => sendReaction(emoji)} title={isDemo ? "Available after this match is synced" : "React once per emoji"}>
              <span>{emoji}</span><b>{count}</b>
            </button>
          ))}
        </div>
        {isDemo && <p className="tiny-note">Reactions activate when this match is connected to the live database.</p>}
      </section>

      <section className="panel comments-panel">
        <div className="section-title"><div><MessageCircle size={17} /><h2>Match conversation</h2></div><span className="tiny-note">{comments.length} comments</span></div>
        {loadingSocial ? <p className="muted">Loading conversation...</p> : comments.length ? (
          <div className="comment-list">
            {comments.map((item) => <article className="comment" key={item.id}><div className="comment-avatar">{(item.nickname || "C").slice(0, 1).toUpperCase()}</div><div><strong>{item.nickname}</strong><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString()}</small></div></article>)}
          </div>
        ) : <p className="muted">No comments yet. Be the first to start the conversation.</p>}
        {isDemo ? <p className="tiny-note">Commenting activates when this match is connected to the live database.</p> : (
          <form className="comment-form-wrap" onSubmit={submitComment}>
            <input className="nickname-input" value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={24} placeholder="Nickname" aria-label="Nickname" />
            <div className="comment-form">
              <input value={comment} onChange={(event) => setComment(event.target.value)} maxLength={400} placeholder="Share your reaction..." aria-label="Write a comment" />
              <button type="submit" disabled={!comment.trim() || !nickname.trim() || sendingComment} aria-label="Send comment"><Send size={17} /></button>
            </div>
          </form>
        )}
        <p className="tiny-note">Keep it respectful. Inappropriate comments may be removed.</p>
      </section>
    </main>
  );
}

export default function App() {
  const [dark, setDark] = useState(false);
  const [sport, setSport] = useState("All");
  const [tab, setTab] = useState("live");
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState("");
  const [notice, setNotice] = useState("");

  const reportError = useCallback((message) => setNotice(message), []);

  const loadMatches = useCallback(async () => {
    if (!supabase || !isSupabaseConfigured) {
      setMatches([]);
      setLoading(false);
      setDataError("Supabase is not configured in this build.");
      return;
    }
    const { data, error } = await supabase.from("matches").select("*").order("last_synced_at", { ascending: false });
    if (error) {
      setDataError(error.message);
      setMatches([]);
    } else {
      setDataError("");
      setMatches((data || []).map(fromDatabase));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadMatches();
    if (!supabase) return undefined;
    const channel = supabase.channel("spoural-match-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, loadMatches)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadMatches]);

  const sports = useMemo(() => ["All", ...Array.from(new Set(matches.map((item) => item.sport))).sort()], [matches]);
  const filtered = matches.filter((match) => sport === "All" || match.sport === sport);
  const visible = filtered.filter((match) => tab === "all" || match.status === tab);
  const liveCount = matches.filter((match) => match.status === "live").length;
  const lastUpdated = matches.reduce((latest, item) => {
    const value = item.updatedAt ? new Date(item.updatedAt).getTime() : 0;
    return Math.max(latest, value);
  }, 0);

  return (
    <div className={`app-shell ${dark ? "dark" : ""}`}>
      <header className="topbar">
        <a className="brand" href="#home" onClick={() => setSelectedMatch(null)}><span className="brand-mark"><Activity size={19} /></span><span>spoural<span className="brand-dot">.</span></span></a>
        <div className="topbar-right">
          <span className="live-caption"><i /> CAMPUS SPORTS LIVE</span>
          <button className="theme-button" onClick={() => setDark(!dark)} aria-label="Toggle theme">{dark ? <Sun size={16} /> : <Moon size={16} />}<span>{dark ? "Light" : "Dark"}</span></button>
        </div>
      </header>

      {selectedMatch ? <MatchCenter match={selectedMatch} onBack={() => setSelectedMatch(null)} onError={reportError} /> : (
        <main className="page">
          <section className="hero">
            <div><span className="eyebrow">CHARUSAT · INTER-COLLEGE CHAMPIONSHIP</span><h1>Every match.<br /><em>One campus.</em></h1><p>Follow the score. Back your college. Be part of the moment.</p></div>
            <div className="hero-stat"><span className="pulse-ring"><Radio size={23} /></span><strong>{liveCount}</strong><small>matches live</small></div>
          </section>

          <section className="sport-section">
            <div className="section-title"><div><CircleDot size={17} /><h2>Choose your sport</h2></div></div>
            <div className="sport-filter">{sports.map((item) => <button key={item} onClick={() => setSport(item)} className={sport === item ? "active" : ""}>{item}</button>)}</div>
          </section>

          <section className="matches-section">
            <div className="section-title section-title-tabs"><div><Radio size={17} /><h2>Matches</h2></div><div className="tabs">
              {[[ "live", "Live" ], [ "upcoming", "Upcoming" ], [ "finished", "Results" ], [ "all", "All" ]].map(([value, label]) => <button key={value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{label}{value === "live" && <b>{liveCount}</b>}</button>)}
            </div></div>
            {loading ? <div className="empty-state"><RefreshCw size={22} /><strong>Loading campus matches...</strong><span>Connecting to the live score database.</span></div>
              : dataError ? <div className="empty-state"><AlertCircle size={23} /><strong>Could not load live matches</strong><span>{dataError}</span><button className="primary-button" onClick={loadMatches}>Try again</button></div>
              : visible.length ? <div className="match-grid">{visible.map((match) => <MatchCard key={match.id} match={match} onOpen={setSelectedMatch} />)}</div>
              : <div className="empty-state"><CalendarDays size={25} /><strong>{matches.length ? `No ${tab === "all" ? "" : tab + " "}matches here` : "Waiting for the first score sync"}</strong><span>{matches.length ? "Try another sport or match filter." : "The scraper will populate this page after its first successful run."}</span><button className="primary-button" onClick={loadMatches}>Refresh matches</button></div>}
          </section>

          <section className="callout"><div className="callout-icon"><Flame size={19} /></div><div><strong>The game is better together.</strong><p>Open any match to predict, react and join the conversation.</p></div></section>
          <p className="tiny-note feed-updated">{lastUpdated ? `Last data sync: ${new Date(lastUpdated).toLocaleString()}` : "Waiting for first data sync"} · Refreshes automatically when the database changes.</p>
        </main>
      )}

      {notice && <div className="notice-toast" role="status"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}
      <footer className="footer"><span>spoural<span className="brand-dot">.</span></span><span>Made for the campus crowd.</span><span><ShieldCheck size={13} /> Community first</span></footer>
    </div>
  );
}
