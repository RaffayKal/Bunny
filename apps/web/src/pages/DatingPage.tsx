import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  DATING_INTENT_TAGS,
  DATING_INTRO_NOTE_MAX,
  DATING_PHOTO_GUIDELINES,
  DATING_PHOTO_LIMIT,
  datingContactInfoError,
  prohibitedServicesError,
  type DatingProfileDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { DatingPhotoCarousel } from "../components/DatingPhotoCarousel";
import { ContactInfoWarning } from "../components/ContactInfoWarning";

type DatingTab = "discover" | "likes" | "matches";
type DatingView = "deck" | "grid";

export function DatingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<DatingTab>("discover");
  const [view, setView] = useState<DatingView>("deck");
  const [profiles, setProfiles] = useState<DatingProfileDto[]>([]);
  const [likes, setLikes] = useState<DatingProfileDto[]>([]);
  const [matches, setMatches] = useState<DatingProfileDto[]>([]);
  const [mine, setMine] = useState<DatingProfileDto | null>(null);
  const [deckIndex, setDeckIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [county, setCounty] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [sfwConfirmed, setSfwConfirmed] = useState(false);
  const [introNote, setIntroNote] = useState("");
  const [swipe, setSwipe] = useState<"like" | "pass" | "">("");
  const [feedback, setFeedback] = useState("");
  const [matchProfile, setMatchProfile] = useState<DatingProfileDto | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [form, setForm] = useState({
    bio: "",
    age: "25",
    interests: "",
    intentTags: [] as string[],
    lookingFor: "",
    promptQuestion: "A perfect Sunday looks like",
    promptAnswer: "",
    country: user?.country || "US",
    city: user?.city || "",
    county: "",
  });

  const current = profiles[deckIndex] || null;

  async function load() {
    const params = new URLSearchParams();
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    if (county) params.set("county", county);
    const data = await api<{ profiles: DatingProfileDto[] }>(`/api/dating?${params.toString()}`);
    setProfiles(data.profiles);
    setDeckIndex(0);
    setExpanded(false);
    if (user) {
      const [mineData, likesData, matchData] = await Promise.all([
        api<{ profile: DatingProfileDto | null }>("/api/dating/me"),
        api<{ profiles: DatingProfileDto[] }>("/api/dating/likes"),
        api<{ profiles: DatingProfileDto[] }>("/api/dating/matches"),
      ]);
      setMine(mineData.profile);
      setLikes(likesData.profiles);
      setMatches(matchData.profiles);
      if (mineData.profile) {
        setForm({
          bio: mineData.profile.bio,
          age: String(mineData.profile.age || 25),
          interests: mineData.profile.interests.join(", "),
          intentTags: mineData.profile.intentTags,
          lookingFor: mineData.profile.lookingFor,
          promptQuestion: mineData.profile.promptQuestion || "A perfect Sunday looks like",
          promptAnswer: mineData.profile.promptAnswer,
          country: mineData.profile.country,
          city: mineData.profile.city,
          county: mineData.profile.county,
        });
      }
    } else {
      setMine(null);
      setLikes([]);
      setMatches([]);
    }
  }

  useEffect(() => {
    void load().catch((err) => setError(err.message));
  }, [user?.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (tab !== "discover" || view !== "deck" || editing) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        void act("pass");
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        void act("interested");
      }
      if (event.key === "z" || event.key === "Z") {
        event.preventDefault();
        void rewind();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    const blocked = datingContactInfoError(user.name, form.bio, form.interests, form.lookingFor, form.promptQuestion, form.promptAnswer)
      || prohibitedServicesError(form.bio, form.interests, form.lookingFor, form.promptQuestion, form.promptAnswer);
    if (blocked) {
      showError(blocked);
      return;
    }
    setError("");
    try {
      const data = await api<{ profile: DatingProfileDto }>("/api/dating/me", {
        method: "PUT",
        body: JSON.stringify({
          ...form,
          age: Number(form.age),
          interests: form.interests.split(",").map((item) => item.trim()).filter(Boolean),
        }),
      });
      setMine(data.profile);
      setNotice("Dating profile saved. You can upload up to 6 photos.");
      setEditing(false);
      await load();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Could not save Dating profile");
    }
  }

  function showError(message: string) {
    setError(message);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function uploadPhotos(files: FileList | null) {
    if (!files?.length) return;
    if (!sfwConfirmed) {
      showError("Confirm these photos are of you before uploading.");
      return;
    }
    const body = new FormData();
    Array.from(files).slice(0, DATING_PHOTO_LIMIT).forEach((file) => body.append("photos", file));
    body.append("sfwConfirmed", "true");
    setError("");
    try {
      const data = await api<{ profile: DatingProfileDto }>("/api/dating/me/photos", { method: "POST", body });
      setMine(data.profile);
      setNotice("Photos uploaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload photos");
    }
  }

  async function act(action: "interested" | "pass", profile = current) {
    if (!profile) return;
    if (!user) {
      navigate("/login");
      return;
    }
    const note = action === "interested" ? introNote.trim() : "";
    const blocked = action === "interested" ? datingContactInfoError(note) || prohibitedServicesError(note) : null;
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    setBusyAction(true);
    setSwipe(action === "pass" ? "pass" : "like");
    setFeedback(action === "pass" ? "Pass" : "Like");
    try {
      const data = await api<{ matched: boolean; chatUserId?: string | null }>(`/api/dating/${profile.userId}/${action}`, {
        method: "POST",
        body: JSON.stringify(action === "interested" ? { introNote: note } : {}),
      });
      await new Promise((resolve) => window.setTimeout(resolve, 280));
      setNotice(
        action === "pass"
          ? "Passed. Press Z or Rewind to undo."
          : data.matched
            ? "It's a match. Open the private chat."
            : "Liked. They can see who liked them for free.",
      );
      setIntroNote("");
      setNoteOpen(false);
      setProfiles((items) => items.filter((item) => item.userId !== profile.userId));
      setLikes((items) => items.filter((item) => item.userId !== profile.userId));
      setDeckIndex(0);
      setExpanded(false);
      if (data.matched) {
        const matchData = await api<{ profiles: DatingProfileDto[] }>("/api/dating/matches");
        setMatches(matchData.profiles);
        setMatchProfile(profile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that action");
    } finally {
      setSwipe("");
      setFeedback("");
      setBusyAction(false);
    }
  }

  async function rewind() {
    if (!user) {
      navigate("/login");
      return;
    }
    setError("");
    try {
      const data = await api<{ profile: DatingProfileDto | null }>("/api/dating/rewind", { method: "POST" });
      setNotice("Last pass rewound.");
      if (data.profile) setProfiles((items) => [data.profile!, ...items.filter((item) => item.userId !== data.profile!.userId)]);
      else await load();
      setDeckIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rewind that pass");
    }
  }

  async function reportAndBlock(userId: string) {
    if (!user) {
      navigate("/login");
      return;
    }
    setError("");
    try {
      await api(`/api/dating/${userId}/report`, {
        method: "POST",
        body: JSON.stringify({ reason: "safety", details: "Reported and blocked from Dating.", block: true }),
      });
      setNotice("Reported and blocked.");
      setProfiles((items) => items.filter((item) => item.userId !== userId));
      setLikes((items) => items.filter((item) => item.userId !== userId));
      setMatches((items) => items.filter((item) => item.userId !== userId));
      setExpanded(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not report that profile");
    }
  }

  function openChat(userId: string) {
    if (!user) {
      navigate("/login");
      return;
    }
    navigate(`/dating/chat/${userId}`);
  }

  function toggleIntent(tag: string) {
    setForm((currentForm) => ({
      ...currentForm,
      intentTags: currentForm.intentTags.includes(tag)
        ? currentForm.intentTags.filter((item) => item !== tag)
        : [...currentForm.intentTags, tag],
    }));
  }

  return (
    <div className="dating-app">
      <div className="dating-toolbar">
        <nav className="dating-tabs" aria-label="Dating">
          <button type="button" className={tab === "discover" ? "active" : ""} onClick={() => setTab("discover")}>Discover</button>
          <button type="button" className={tab === "likes" ? "active" : ""} onClick={() => (user ? setTab("likes") : navigate("/login"))}>
            Likes You{likes.length ? ` · ${likes.length}` : ""}
          </button>
          <button type="button" className={tab === "matches" ? "active" : ""} onClick={() => (user ? setTab("matches") : navigate("/login"))}>
            Matches{matches.length ? ` · ${matches.length}` : ""}
          </button>
        </nav>
        {tab === "discover" && (
          <form
            className="dating-filters"
            onSubmit={(e) => {
              e.preventDefault();
              void load().catch((err) => setError(err.message));
            }}
          >
            <CountrySelect value={country} onChange={setCountry} allowEmpty />
            <input aria-label="City" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
            <input aria-label="County" placeholder="County" value={county} onChange={(e) => setCounty(e.target.value)} />
            <button className="dating-filter-btn" type="submit">Filter</button>
          </form>
        )}
        {tab === "discover" && (
          <div className="dating-view-toggle">
            <button type="button" className={view === "deck" ? "active" : ""} onClick={() => setView("deck")}>Deck</button>
            <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")}>Grid</button>
          </div>
        )}
        <button className="dating-profile-btn" type="button" onClick={() => (user ? setEditing((value) => !value) : navigate("/login"))}>
          {mine ? "Edit profile" : "Create profile"}
        </button>
      </div>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      {matchProfile ? (
        <div className="match-modal" role="dialog" aria-label="It's a match">
          <div className="match-sheet card">
            <p className="badge">It's a match</p>
            <h2>You and {matchProfile.name} liked each other</h2>
            <p className="muted">Open a private chat for this match. Viewing is free. Sending messages uses membership.</p>
            <div className="row">
              <button className="btn" type="button" onClick={() => openChat(matchProfile.userId)}>Open Private Chat</button>
              <button className="btn secondary" type="button" onClick={() => setMatchProfile(null)}>Keep browsing</button>
            </div>
          </div>
        </div>
      ) : null}

      {editing && (
        <form className="card dating-editor" onSubmit={(e) => void saveProfile(e)}>
          <h2>{mine ? "Edit Dating profile" : "Create Dating profile"}</h2>
          <p className="muted">{DATING_PHOTO_GUIDELINES}</p>
          <ContactInfoWarning dating values={[user?.name, form.bio, form.interests, form.lookingFor, form.promptQuestion, form.promptAnswer]} />
          <label className="field">Age<input required type="number" min={18} max={99} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} /></label>
          <label className="field">Bio<textarea required minLength={10} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></label>
          <label className="field">Interests<input value={form.interests} onChange={(e) => setForm({ ...form, interests: e.target.value })} placeholder="Coffee, live music, hiking" /></label>
          <fieldset className="field">
            <legend>Dating intent</legend>
            <div className="row">
              {DATING_INTENT_TAGS.map((tag) => (
                <label key={tag} className="row">
                  <input type="checkbox" checked={form.intentTags.includes(tag)} onChange={() => toggleIntent(tag)} />
                  {tag}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">Looking for<input value={form.lookingFor} onChange={(e) => setForm({ ...form, lookingFor: e.target.value })} /></label>
          <label className="field">Conversation prompt<input value={form.promptQuestion} onChange={(e) => setForm({ ...form, promptQuestion: e.target.value })} /></label>
          <label className="field">Prompt answer<textarea value={form.promptAnswer} onChange={(e) => setForm({ ...form, promptAnswer: e.target.value })} /></label>
          <div className="filters">
            <div className="field">
              <span id="dating-country-label">Country</span>
              <CountrySelect labelledBy="dating-country-label" value={form.country} onChange={(next) => setForm({ ...form, country: next })} />
            </div>
            <label className="field">City<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
            <label className="field">County<input value={form.county} onChange={(e) => setForm({ ...form, county: e.target.value })} /></label>
          </div>
          <button className="btn" type="submit">Save profile</button>
          {mine && (
            <div className="stack" style={{ marginTop: 16 }}>
              <label className="row">
                <input type="checkbox" checked={sfwConfirmed} onChange={(e) => setSfwConfirmed(e.target.checked)} />
                These photos are of me.
              </label>
              <label className="field">Upload up to 6 photos
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => void uploadPhotos(e.target.files)} />
              </label>
              <div className="dating-editor-photos">
                {mine.photos.map((photo) => (
                  <div key={photo.id} className="card">
                    <img src={photo.url} alt="Dating profile" />
                    <div className="row">
                      <button
                        className="btn secondary"
                        type="button"
                        onClick={() => {
                          setError("");
                          void api(`/api/dating/me/photos/${photo.id}`, { method: "PATCH", body: JSON.stringify({ isPrimary: true }) })
                            .then(() => load())
                            .catch((err) => setError(err instanceof Error ? err.message : "Could not update the primary photo"));
                        }}
                      >
                        {photo.isPrimary ? "Primary photo" : "Make primary"}
                      </button>
                      <button
                        className="btn danger"
                        type="button"
                        onClick={() => {
                          setError("");
                          void api(`/api/dating/me/photos/${photo.id}`, { method: "DELETE" })
                            .then(() => load())
                            .catch((err) => setError(err instanceof Error ? err.message : "Could not remove that photo"));
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      {tab === "discover" && (
        <>
          {view === "deck" && current && (
            <div className="dating-deck">
              <div className="dating-stack">
                {profiles[1] && (
                  <article className="dating-deck-card peek" aria-hidden="true">
                    <DatingPhotoCarousel photos={profiles[1].photos} alt="" name={profiles[1].name} tall />
                  </article>
                )}
                <article className={`dating-deck-card ${expanded ? "open" : ""} ${swipe === "like" ? "swipe-like" : ""} ${swipe === "pass" ? "swipe-pass" : ""}`}>
                  {feedback ? <div className={`dating-feedback ${swipe}`}>{feedback}</div> : null}
                  <div className="dating-card-media">
                    <DatingPhotoCarousel
                      photos={current.photos}
                      alt={`${current.name} Dating photos`}
                      name={current.name}
                      tall
                      onSwipe={(direction) => void act(direction === "left" ? "pass" : "interested")}
                    />
                    <button type="button" className="dating-frost" onClick={() => setExpanded((value) => !value)}>
                      <div className="dating-frost-row">
                        <h2>{current.name}{current.age ? `, ${current.age}` : ""}</h2>
                        {current.verifiedBadge ? <span className="dating-verified">Verified</span> : null}
                      </div>
                      <div className="dating-frost-meta">
                        <span className={`dating-fresh-pill ${current.activityLabel === "Active recently" ? "on" : ""}`}>
                          <span className={`dating-fresh ${current.activityLabel === "Active recently" ? "on" : ""}`} />
                          {current.activityLabel}
                        </span>
                        <span>{[current.city, current.county].filter(Boolean).join(", ")}</span>
                      </div>
                      {current.intentTags[0] ? <span className="dating-intent">{current.intentTags[0]}</span> : null}
                      <span className="dating-expand-hint">{expanded ? "Hide details" : "Tap for bio and prompts"}</span>
                    </button>
                  </div>
                  {expanded && (
                    <div className="dating-details">
                      <p>{current.bio}</p>
                      {current.lookingFor ? <p><strong>Looking for:</strong> {current.lookingFor}</p> : null}
                      {current.promptAnswer ? <p><strong>{current.promptQuestion || "Prompt"}:</strong> {current.promptAnswer}</p> : null}
                      <div className="row">
                        {current.intentTags.map((tag) => <span key={tag} className="dating-intent">{tag}</span>)}
                        {current.interests.map((interest) => <span key={interest} className="badge">{interest}</span>)}
                      </div>
                      <div className="row">
                        <Link className="btn secondary" to={`/dating/${current.userId}`}>View profile</Link>
                        <button className="btn danger" type="button" onClick={() => void reportAndBlock(current.userId)}>Report & Block</button>
                      </div>
                    </div>
                  )}
                </article>
              </div>
              {noteOpen && (
                <label className="field dating-note-field">Like with a note
                  <input maxLength={DATING_INTRO_NOTE_MAX} value={introNote} onChange={(e) => setIntroNote(e.target.value)} placeholder="A short, respectful hello" />
                  <ContactInfoWarning dating values={[introNote]} />
                </label>
              )}
              <div className="dating-dock">
                <button type="button" className="dating-dock-btn rewind" onClick={() => void rewind()} aria-label="Rewind last pass" title="Rewind last pass">↺</button>
                <button type="button" className="dating-dock-btn pass" disabled={busyAction} onClick={() => void act("pass")} aria-label="Pass" title="Pass">✕</button>
                <button type="button" className="dating-dock-btn like" disabled={busyAction} onClick={() => void act("interested")} aria-label="Like" title="Like">♥</button>
                <button type="button" className="dating-dock-btn note" onClick={() => setNoteOpen((value) => !value)} aria-label="Like with note" title="Like with a note">✎</button>
              </div>
              <p className="dating-hint">← Pass · → Like · Z Rewind</p>
            </div>
          )}

          {view === "grid" && (
            <div className="dating-grid">
              {profiles.map((profile) => (
                <DatingGridCard
                  key={profile.id}
                  profile={profile}
                  onOpen={() => {
                    setView("deck");
                    setProfiles((items) => [profile, ...items.filter((item) => item.userId !== profile.userId)]);
                    setDeckIndex(0);
                  }}
                  onLike={() => void act("interested", profile)}
                  onPass={() => void act("pass", profile)}
                  onReport={() => void reportAndBlock(profile.userId)}
                />
              ))}
            </div>
          )}
          {profiles.length === 0 && <p className="muted">No Dating profiles match those filters yet.</p>}
        </>
      )}

      {tab === "likes" && (
        <section>
          <h2>Likes You</h2>
          <p className="muted">Every like is visible. Nothing is blurred. Messaging still uses the $0.99 USD/month + applicable taxes membership.</p>
          <div className="dating-grid">
            {likes.map((profile) => (
              <DatingGridCard
                key={profile.id}
                profile={profile}
                onOpen={() => navigate(`/dating/${profile.userId}`)}
                onLike={() => void act("interested", profile)}
                onPass={() => void act("pass", profile)}
                onReport={() => void reportAndBlock(profile.userId)}
              />
            ))}
          </div>
          {likes.length === 0 && <p className="muted">No likes yet.</p>}
        </section>
      )}

      {tab === "matches" && (
        <section>
          <h2>Matches</h2>
          <p className="muted">Mutual likes open a private chat. Viewing the room is free. Sending messages uses membership.</p>
          <div className="dating-grid">
            {matches.map((profile) => (
              <article key={profile.id} className="dating-grid-card">
                <DatingPhotoCarousel photos={profile.photos} alt={`${profile.name} Dating photos`} name={profile.name} />
                <div className="dating-card-body">
                  <h2>{profile.name}{profile.age ? `, ${profile.age}` : ""}</h2>
                  {profile.introNote ? <p><strong>Intro note:</strong> {profile.introNote}</p> : null}
                  <div className="row">
                    <Link className="btn secondary" to={`/dating/${profile.userId}`}>View profile</Link>
                    <button className="btn" type="button" onClick={() => openChat(profile.userId)}>Open Private Chat</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {matches.length === 0 && <p className="muted">No matches yet.</p>}
        </section>
      )}
    </div>
  );
}

function DatingGridCard({
  profile,
  onOpen,
  onLike,
  onPass,
  onReport,
}: {
  profile: DatingProfileDto;
  onOpen: () => void;
  onLike: () => void;
  onPass: () => void;
  onReport: () => void;
}) {
  return (
    <article className="dating-grid-card">
      <div className="dating-grid-photo" onClick={onOpen} onKeyDown={(event) => { if (event.key === "Enter") onOpen(); }} role="button" tabIndex={0}>
        <DatingPhotoCarousel photos={profile.photos} alt={`${profile.name} Dating photos`} name={profile.name} />
      </div>
      <div className="dating-card-body">
        <div className="spread">
          <h2>{profile.name}{profile.age ? `, ${profile.age}` : ""}</h2>
          {profile.verifiedBadge ? <span className="dating-verified">Verified</span> : null}
        </div>
        <p className="muted">
          <span className={`dating-fresh ${profile.activityLabel === "Active recently" ? "on" : ""}`} />
          {profile.activityLabel} · {[profile.city, profile.county].filter(Boolean).join(", ")}
        </p>
        {profile.intentTags[0] ? <span className="dating-intent">{profile.intentTags[0]}</span> : null}
        {profile.introNote ? <p><strong>Intro note:</strong> {profile.introNote}</p> : null}
        <div className="row">
          <button className="btn" type="button" onClick={onLike}>Like</button>
          <button className="btn secondary" type="button" onClick={onPass}>Pass</button>
          <button className="btn danger" type="button" onClick={onReport}>Report & Block</button>
        </div>
      </div>
    </article>
  );
}

export function DatingProfilePage({ userId }: { userId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<DatingProfileDto | null>(null);
  const [introNote, setIntroNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ profile: DatingProfileDto }>(`/api/dating/${userId}`)
      .then((data) => setProfile(data.profile))
      .catch((err) => setError(err.message));
  }, [userId]);

  if (error) return <div className="error">{error}</div>;
  if (!profile) return <p>Loading Dating profile…</p>;

  return (
    <article className="dating-deck-card open">
      <DatingPhotoCarousel photos={profile.photos} alt={`${profile.name} Dating photos`} name={profile.name} tall />
      <div className="dating-details">
        <p className="muted"><Link to="/dating">Back to Dating</Link></p>
        <h1>{profile.name}{profile.age ? `, ${profile.age}` : ""}</h1>
        <p>
          <span className={`dating-fresh ${profile.activityLabel === "Active recently" ? "on" : ""}`} />
          {profile.activityLabel} · {[profile.city, profile.county, profile.country].filter(Boolean).join(", ")}
        </p>
        <p>{profile.bio}</p>
        {profile.lookingFor ? <p><strong>Looking for:</strong> {profile.lookingFor}</p> : null}
        {profile.promptAnswer ? <p><strong>{profile.promptQuestion || "Prompt"}:</strong> {profile.promptAnswer}</p> : null}
        {profile.introNote ? <p><strong>Intro note:</strong> {profile.introNote}</p> : null}
        <div className="row">
          {profile.intentTags.map((tag) => <span key={tag} className="dating-intent">{tag}</span>)}
          {profile.interests.map((interest) => <span key={interest} className="badge">{interest}</span>)}
        </div>
        <label className="field">Optional intro note
          <input maxLength={DATING_INTRO_NOTE_MAX} value={introNote} onChange={(e) => setIntroNote(e.target.value)} />
        </label>
        <div className="row">
          <ContactInfoWarning dating values={[introNote]} />
          <button
            className="btn"
            type="button"
            onClick={() => {
              if (!user) {
                navigate("/login");
                return;
              }
              const blocked = datingContactInfoError(introNote) || prohibitedServicesError(introNote);
              if (blocked) {
                setError(blocked);
                return;
              }
              void api<{ matched: boolean }>(`/api/dating/${profile.userId}/interested`, { method: "POST", body: JSON.stringify({ introNote }) })
                .then((data) => navigate(data.matched ? `/dating/chat/${profile.userId}` : "/dating"));
            }}
          >
            Like
          </button>
          <button className="btn secondary" type="button" onClick={() => user ? void api(`/api/dating/${profile.userId}/pass`, { method: "POST" }).then(() => navigate("/dating")) : navigate("/login")}>Pass</button>
          {profile.matched ? (
            <button
              className="btn secondary"
              type="button"
              onClick={() => {
                if (!user) {
                  navigate("/login");
                  return;
                }
                navigate(`/dating/chat/${profile.userId}`);
              }}
            >
              Open Private Chat
            </button>
          ) : null}
          <button
            className="btn danger"
            type="button"
            onClick={() => {
              if (!user) {
                navigate("/login");
                return;
              }
              void api(`/api/dating/${profile.userId}/report`, {
                method: "POST",
                body: JSON.stringify({ reason: "safety", details: "Reported and blocked from Dating.", block: true }),
              }).then(() => navigate("/dating"));
            }}
          >
            Report & Block
          </button>
        </div>
      </div>
    </article>
  );
}
