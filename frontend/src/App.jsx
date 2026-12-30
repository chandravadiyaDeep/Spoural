import { useMemo, useState } from "react";
import {
  Activity, ArrowLeft, CalendarDays, ChevronRight, CircleDot,
  Flame, MessageCircle, Moon, Radio, Send, ShieldCheck, Sun,
  Trophy, Zap
} from "lucide-react";

// Demo records make the interface previewable before Supabase is configured.
// Replace these records with Supabase queries once credentials and schema are ready.
const DEMO_MATCHES = [
  { id: "demo-1", sport: "Kabaddi", category: "Girls", competition: "Charusat Spoural", teamA: "MTIN", teamB: "CSE-DEPSTAR", scoreA: 18, scoreB: 14, status: "live", phase: "H1", updated: "Just now" },
  { id: "demo-2", sport: "Kabaddi", category: "Girls", competition: "Charusat Spoural", teamA: "CE-CSPIT", teamB: "CMPICA", scoreA: 19, scoreB: 34, status: "live", phase: "H1", updated: "Just now" },
  { id: "demo-3", sport: "Football", category: "Boys", competition: "Charusat Spoural", teamA: "IIIM", teamB: "CE-CSPIT", scoreA: 2, scoreB: 0, status: "finished", phase: "Final", result: "IIIM won 2–0" },
  { id: "demo-4", sport: "Football", category: "Girls", competition: "Charusat Spoural", teamA: "AIML-CSPIT", teamB: "CSE-DEPSTAR", scoreA: 0, scoreB: 0, status: "finished", phase: "Final", result: "AIML-CSPIT won 1–0 on penalties" },
  { id: "demo-5", sport: "Badminton", category: "Boys", competition: "Charusat Spoural", teamA: "CSPIT", teamB: "DEPSTAR", status: "upcoming", phase: "Today · 17:30" }
];

const SPORTS = ["All", "Football", "Kabaddi", "Volleyball", "Basketball", "Badminton", "Table Tennis", "Cricket", "Kho-Kho"];

function MatchCard({ match, onOpen }) {
  return (
    <button className="match-card" onClick={() => onOpen(match)} aria-label={`Open ${match.sport}: ${match.teamA} versus ${match.teamB}`}>
      <div className="match-meta">
        <span>{match.sport} · {match.category}</span>
        <span className={`status status-${match.status}`}>{match.status === "live" ? <><i /> LIVE</> : match.status.toUpperCase()}</span>
      </div>
      <div className="team-line">
        <span>{match.teamA}</span>
        <strong>{match.status === "upcoming" ? "—" : match.scoreA}</strong>
      </div>
      <div className="team-line">
        <span>{match.teamB}</span>
        <strong>{match.status === "upcoming" ? "—" : match.scoreB}</strong>
      </div>
      <div className="match-foot">
        <span>{match.result || match.phase}</span>
        <span className="open-link">Match centre <ChevronRight size={14} /></span>
      </div>
    </button>
  );
}

function MatchCenter({ match, onBack, dark }) {
  const [choice, setChoice] = useState("");
  const [predictionSaved, setPredictionSaved] = useState(false);
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState([
    { name: "Campus fan", text: "Come on team! 💪", time: "Demo comment" },
    { name: "Anonymous student", text: "This match is getting intense 🔥", time: "Demo comment" }
  ]);
  const [reactions, setReactions] = useState({ "🔥": 8, "👏": 5, "💪": 3, "❤️": 2 });

  function submitComment(event) {
    event.preventDefault();
    const clean = comment.trim();
    if (!clean) return;
    setComments((old) => [...old, { name: "You", text: clean, time: "Just now" }]);
    setComment("");
  }

  return (
    <main className="page match-page">
      <button className="back-button" onClick={onBack}><ArrowLeft size={15} /> All matches</button>
      <div className="match-heading">
        <span className="eyebrow">{match.competition} · {match.sport} ({match.category})</span>
        <h1>{match.teamA} <span>vs</span> {match.teamB}</h1>
        <span className={`status status-${match.status}`}>{match.status === "live" ? <><i /> LIVE NOW</> : match.status.toUpperCase()}</span>
      </div>

      <section className="score-panel">
        <div className="score-team"><span>{match.teamA}</span><strong>{match.status === "upcoming" ? "—" : match.scoreA}</strong></div>
        <div className="score-divider">:</div>
        <div className="score-team"><span>{match.teamB}</span><strong>{match.status === "upcoming" ? "—" : match.scoreB}</strong></div>
        <p>{match.phase} {match.status === "live" ? "· Score is a demo until connected to live data" : ""}</p>
      </section>

      <section className="panel">
        <div className="section-title"><div><Trophy size={17} /><h2>Predict the winner</h2></div><span className="tiny-note">Demo interaction</span></div>
        {match.status === "finished" ? <p className="muted">Predictions are closed for this match.</p> : (
          <>
            <div className="prediction-options">
              {[match.teamA, match.teamB, ...(match.sport === "Football" ? ["Draw"] : [])].map((item) => (
                <button key={item} className={`choice ${choice === item ? "selected" : ""}`} onClick={() => { setChoice(item); setPredictionSaved(false); }}>{item}</button>
              ))}
            </div>
            <button className="primary-button" disabled={!choice || predictionSaved} onClick={() => setPredictionSaved(true)}>{predictionSaved ? "Prediction saved (demo)" : "Submit prediction"}</button>
            <p className="tiny-note">Predictions will be linked to your anonymous account after setup.</p>
          </>
        )}
      </section>

      <section className="panel">
        <div className="section-title"><div><Zap size={17} /><h2>Live reactions</h2></div><span className="tiny-note">Tap to react</span></div>
        <div className="reaction-row">
          {Object.entries(reactions).map(([emoji, count]) => (
            <button className="reaction" key={emoji} onClick={() => setReactions((old) => ({ ...old, [emoji]: old[emoji] + 1 }))}>
              <span>{emoji}</span><b>{count}</b>
            </button>
          ))}
        </div>
      </section>

      <section className="panel comments-panel">
        <div className="section-title"><div><MessageCircle size={17} /><h2>Match conversation</h2></div><span className="tiny-note">{comments.length} demo comments</span></div>
        <div className="comment-list">
          {comments.map((item, index) => <article className="comment" key={index}><div className="comment-avatar">{item.name.slice(0, 1).toUpperCase()}</div><div><strong>{item.name}</strong><p>{item.text}</p><small>{item.time}</small></div></article>)}
        </div>
        <form className="comment-form" onSubmit={submitComment}>
          <input value={comment} onChange={(event) => setComment(event.target.value)} maxLength={400} placeholder="Share your reaction..." aria-label="Write a comment" />
          <button type="submit" disabled={!comment.trim()} aria-label="Send comment"><Send size={17} /></button>
        </form>
        <p className="tiny-note">Demo comments are stored only in this browser session.</p>
      </section>
    </main>
  );
}

export default function App() {
  const [dark, setDark] = useState(false);
  const [sport, setSport] = useState("All");
  const [tab, setTab] = useState("live");
  const [selectedMatch, setSelectedMatch] = useState(null);

  const matches = useMemo(() => DEMO_MATCHES.filter((match) => sport === "All" || match.sport === sport), [sport]);
  const visible = matches.filter((match) => tab === "all" || match.status === tab);
  const liveCount = DEMO_MATCHES.filter((match) => match.status === "live").length;

  return (
    <div className={`app-shell ${dark ? "dark" : ""}`}>
      <header className="topbar">
        <a className="brand" href="#home" onClick={() => setSelectedMatch(null)}><span className="brand-mark"><Activity size={19} /></span><span>spoural<span className="brand-dot">.</span></span></a>
        <div className="topbar-right">
          <span className="live-caption"><i /> CAMPUS SPORTS LIVE</span>
          <button className="theme-button" onClick={() => setDark(!dark)} aria-label="Toggle theme">{dark ? <Sun size={16} /> : <Moon size={16} />}<span>{dark ? "Light" : "Dark"}</span></button>
        </div>
      </header>

      {!selectedMatch ? (
        <main className="page">
          <section className="hero">
            <div><span className="eyebrow">CHARUSAT · INTER-COLLEGE CHAMPIONSHIP</span><h1>Every match.<br /><em>One campus.</em></h1><p>Follow the score. Back your college. Be part of the moment.</p></div>
            <div className="hero-stat"><span className="pulse-ring"><Radio size={23} /></span><strong>{liveCount}</strong><small>matches live</small></div>
          </section>

          <section className="sport-section">
            <div className="section-title"><div><CircleDot size={17} /><h2>Choose your sport</h2></div></div>
            <div className="sport-filter">
              {SPORTS.map((item) => <button key={item} onClick={() => setSport(item)} className={sport === item ? "active" : ""}>{item}</button>)}
            </div>
          </section>

          <section className="matches-section">
            <div className="section-title section-title-tabs"><div><Radio size={17} /><h2>Matches</h2></div><div className="tabs">
              {[["live", "Live"], ["upcoming", "Upcoming"], ["finished", "Results"], ["all", "All"]].map(([value, label]) => <button key={value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{label}{value === "live" && <b>{liveCount}</b>}</button>)}
            </div></div>
            {visible.length ? <div className="match-grid">{visible.map((match) => <MatchCard key={match.id} match={match} onOpen={setSelectedMatch} />)}</div> : <div className="empty-state"><CalendarDays size={25} /><strong>No {tab === "all" ? "" : tab} matches here</strong><span>Try another sport or match filter.</span></div>}
          </section>

          <section className="callout"><div className="callout-icon"><Flame size={19} /></div><div><strong>The game is better together.</strong><p>Open any match to predict, react and join the conversation.</p></div></section>
        </main>
      ) : <MatchCenter match={selectedMatch} onBack={() => setSelectedMatch(null)} dark={dark} />}

      <footer className="footer"><span>spoural<span className="brand-dot">.</span></span><span>Made for the campus crowd.</span><span><ShieldCheck size={13} /> Community first</span></footer>
    </div>
  );
}
