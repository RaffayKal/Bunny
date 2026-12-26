import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  DATING_AGE_RESTRICTED_MESSAGE,
  DATING_GENDERS,
  DATING_GENDER_LABELS,
  DATING_INTENT_TAGS,
  DATING_INTERESTED_IN_LABELS,
  DATING_INTRO_NOTE_MAX,
  DATING_PHOTO_GUIDELINES,
  DATING_PHOTO_LIMIT,
  datingContactInfoError,
  datingGenderSetupComplete,
  prohibitedServicesError,
  suggestDatingInterestedIn,
  type DatingGender,
  type DatingProfileDto,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { DatingPhotoCarousel } from "../components/DatingPhotoCarousel";
import { DatingSwipeCard } from "../components/DatingSwipeCard";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { RoyalPageCrest } from "../components/RoyalChrome";
import { verificationHref, withReturnTo } from "../lib/drafts";
import { useToast } from "../lib/toast";
import { useRoyalLocation } from "../lib/location";
import { usePlatformControls } from "../lib/platformControls";
import { appendGeoParams } from "../lib/geo";
import { DistancePill } from "../components/DistancePill";
import { LocationDiscoverControls } from "../components/LocationDiscoverControls";
import { UseCurrentLocationButton } from "../components/UseCurrentLocationButton";
import { isCurrentLoad, useLiveReload } from "../lib/liveSync";

type DatingTab = "discover" | "likes" | "matches";
type DatingView = "deck" | "grid";
type AgeStatus = {
  verified: boolean;
  dateOfBirth: string;
  age: number | null;
  restricted: boolean;
  signedIn: boolean;
};

const emptyFilters = {
  minAge: "18",
  maxAge: "99",
  intent: "",
  verified: false,
  activeRecently: false,
  country: "",
  city: "",
  county: "",
};

export function DatingPage() {
  const { user, loading: authLoading } = useAuth();
  const { datingActive } = usePlatformControls();
  const { latitude, longitude, radiusMiles } = useRoyalLocation();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<DatingTab>("discover");
  const [view, setView] = useState<DatingView>("deck");
  const [profiles, setProfiles] = useState<DatingProfileDto[]>([]);
  const [likes, setLikes] = useState<DatingProfileDto[]>([]);
  const [matches, setMatches] = useState<DatingProfileDto[]>([]);
  const [mine, setMine] = useState<DatingProfileDto | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [ageStatus, setAgeStatus] = useState<AgeStatus | null>(null);
  const [dob, setDob] = useState("");
  const [confirm18, setConfirm18] = useState(false);
  const [deckIndex, setDeckIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [builderStep, setBuilderStep] = useState(0);
  const [matchQuery, setMatchQuery] = useState("");
  const [matchFilter, setMatchFilter] = useState<"all" | "start" | "your-turn">("all");
  const [chatMeta, setChatMeta] = useState<Record<string, { lastSenderId?: string; hasMessages: boolean }>>({});
  const [filters, setFilters] = useState(emptyFilters);
  const [draftFilters, setDraftFilters] = useState(emptyFilters);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [sfwConfirmed, setSfwConfirmed] = useState(false);
  const [introNote, setIntroNote] = useState("");
  const [swipe, setSwipe] = useState<"like" | "pass" | "">("");
  const [feedback, setFeedback] = useState("");
  const [matchProfile, setMatchProfile] = useState<DatingProfileDto | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [verifyPromptDismissed, setVerifyPromptDismissed] = useState(() => sessionStorage.getItem("bunny_dating_verify_prompt") === "1");
  const [loading, setLoading] = useState(true);
  const [needsGenderSetup, setNeedsGenderSetup] = useState(false);
  const [form, setForm] = useState({
    bio: "",
    interests: "",
    intentTags: [] as string[],
    lookingFor: "",
    gender: "" as DatingGender | "",
    interestedIn: [] as DatingGender[],
    promptQuestion: "A perfect Sunday looks like",
    promptAnswer: "",
    country: user?.country || "US",
    city: user?.city || "",
    county: "",
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const loadSeqRef = useRef(0);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const current = profiles[deckIndex] || null;
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.minAge !== "18") count += 1;
    if (filters.maxAge !== "99") count += 1;
    if (filters.intent) count += 1;
    if (filters.verified) count += 1;
    if (filters.activeRecently) count += 1;
    if (filters.country) count += 1;
    if (filters.city) count += 1;
    if (filters.county) count += 1;
    return count;
  }, [filters]);

  async function loadAge() {
    const status = await api<AgeStatus>("/api/dating/age-status");
    setAgeStatus(status);
    if (status.dateOfBirth) setDob(status.dateOfBirth);
    return status;
  }

  async function load(nextFilters = filters) {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    const params = new URLSearchParams();
    if (nextFilters.country) params.set("country", nextFilters.country);
    if (nextFilters.city) params.set("city", nextFilters.city);
    if (nextFilters.county) params.set("county", nextFilters.county);
    if (nextFilters.minAge) params.set("minAge", nextFilters.minAge);
    if (nextFilters.maxAge) params.set("maxAge", nextFilters.maxAge);
    if (nextFilters.intent) params.set("intent", nextFilters.intent);
    if (nextFilters.verified) params.set("verified", "true");
    if (nextFilters.activeRecently) params.set("activeRecently", "true");
    appendGeoParams(params, { latitude, longitude, radiusMiles });
    const data = await api<{ profiles: DatingProfileDto[]; needsGenderSetup?: boolean }>(`/api/dating?${params.toString()}`);
    if (!isCurrentLoad(loadSeqRef, seq)) return;
    setProfiles(data.profiles);
    setNeedsGenderSetup(Boolean(data.needsGenderSetup));
    setDeckIndex(0);
    setExpanded(false);
    if (user) {
      const [mineData, likesData, matchData] = await Promise.all([
        api<{ profile: DatingProfileDto | null; needsGenderSetup?: boolean }>("/api/dating/me"),
        api<{ profiles: DatingProfileDto[] }>("/api/dating/likes"),
        api<{ profiles: DatingProfileDto[] }>("/api/dating/matches"),
      ]);
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setMine(mineData.profile);
      setLikes(likesData.profiles);
      setMatches(matchData.profiles);
      setProfileLoaded(true);
      const setupNeeded = Boolean(mineData.needsGenderSetup || mineData.profile?.needsGenderSetup || data.needsGenderSetup);
      setNeedsGenderSetup(setupNeeded);
      const chatData = await api<{ chats: Array<{ otherUser: { userId: string }; lastMessage: { sender: { id: string } } | null }> }>("/api/dating/chats").catch(() => ({ chats: [] }));
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setChatMeta(Object.fromEntries(chatData.chats.map((chat) => [chat.otherUser.userId, { lastSenderId: chat.lastMessage?.sender.id, hasMessages: Boolean(chat.lastMessage) }])));
      if (mineData.profile && !editingRef.current) {
        const suggested = mineData.profile.interestedIn.length
          ? mineData.profile.interestedIn
          : suggestDatingInterestedIn(mineData.profile.lookingFor);
        setForm({
          bio: mineData.profile.bio,
          interests: mineData.profile.interests.join(", "),
          intentTags: mineData.profile.intentTags,
          lookingFor: mineData.profile.lookingFor,
          gender: mineData.profile.gender || "",
          interestedIn: suggested,
          promptQuestion: mineData.profile.promptQuestion || "A perfect Sunday looks like",
          promptAnswer: mineData.profile.promptAnswer,
          country: mineData.profile.country,
          city: mineData.profile.city,
          county: mineData.profile.county,
          latitude: null,
          longitude: null,
        });
        if (setupNeeded) {
          setEditing(true);
          setBuilderStep(0);
        }
      }
    } else {
      setMine(null);
      setLikes([]);
      setMatches([]);
      setProfileLoaded(true);
    }
    if (isCurrentLoad(loadSeqRef, seq)) setLoading(false);
  }

  useEffect(() => {
    void (async () => {
      try {
        const status = await loadAge();
        if (status.verified) await load();
        else setLoading(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load Dating");
        setLoading(false);
      }
    })();
  }, [user?.id, latitude, longitude, radiusMiles]);

  useLiveReload(() => {
    if (!ageStatus?.verified) return;
    void load().catch((err) => setError(err instanceof Error ? err.message : "Could not load Dating"));
  });

  useEffect(() => {
    if (!filtersOpen || !ageStatus?.verified) return;
    const params = new URLSearchParams();
    if (draftFilters.country) params.set("country", draftFilters.country);
    if (draftFilters.city) params.set("city", draftFilters.city);
    if (draftFilters.county) params.set("county", draftFilters.county);
    if (draftFilters.minAge) params.set("minAge", draftFilters.minAge);
    if (draftFilters.maxAge) params.set("maxAge", draftFilters.maxAge);
    if (draftFilters.intent) params.set("intent", draftFilters.intent);
    if (draftFilters.verified) params.set("verified", "true");
    if (draftFilters.activeRecently) params.set("activeRecently", "true");
    appendGeoParams(params, { latitude, longitude, radiusMiles });
    void api<{ profiles: DatingProfileDto[] }>(`/api/dating?${params.toString()}`)
      .then((data) => setPreviewCount(data.profiles.length))
      .catch(() => setPreviewCount(null));
  }, [filtersOpen, draftFilters, ageStatus?.verified, latitude, longitude, radiusMiles]);

  useEffect(() => {
    if (!filtersOpen || !ageStatus?.verified) return;
    setFilters(draftFilters);
    void load(draftFilters).catch((err) => setError(err instanceof Error ? err.message : "Could not load Dating"));
  }, [draftFilters, filtersOpen, ageStatus?.verified]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && filtersOpen) {
        event.preventDefault();
        setFiltersOpen(false);
        return;
      }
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

  async function submitAge(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    setError("");
    try {
      await api("/api/dating/age-verify", {
        method: "POST",
        body: JSON.stringify({ dateOfBirth: dob, confirm18 }),
      });
      const status = await loadAge();
      if (status.verified) await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : DATING_AGE_RESTRICTED_MESSAGE);
    }
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    if (!datingActive) {
      showError("Dating activity is paused right now. New profiles, likes, and matches are temporarily unavailable.");
      return;
    }
    const blocked = datingContactInfoError(user.name, form.bio, form.interests, form.lookingFor, form.promptQuestion, form.promptAnswer)
      || prohibitedServicesError(form.bio, form.interests, form.lookingFor, form.promptQuestion, form.promptAnswer);
    if (blocked) {
      showError(blocked);
      return;
    }
    if (!datingGenderSetupComplete(form.gender, form.interestedIn)) {
      showError("Choose “I am a” and at least one “Interested in” option before saving.");
      setBuilderStep(0);
      return;
    }
    setError("");
    try {
      const data = await api<{ profile: DatingProfileDto }>("/api/dating/me", {
        method: "PUT",
        body: JSON.stringify({
          ...form,
          latitude: form.latitude,
          longitude: form.longitude,
          dateOfBirth: dob || ageStatus?.dateOfBirth,
          interests: form.interests.split(",").map((item) => item.trim()).filter(Boolean),
        }),
      });
      setMine(data.profile);
      setNotice("Dating profile saved. You can upload up to 6 photos.");
      setBuilderStep(1);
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
    if (!datingActive) {
      setError("Dating activity is paused right now. New profiles, likes, and matches are temporarily unavailable.");
      return;
    }
    const note = action === "interested" ? introNote.trim() : "";
    if (note && !user.membershipActive) {
      navigate(withReturnTo("/membership", "/dating"));
      return;
    }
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
      const confirmation =
        action === "pass"
          ? "Passed. Press Z or Rewind to undo."
          : data.matched
            ? "It's a match. Open the private chat."
            : "Liked. They can see who liked them for free.";
      setNotice(confirmation);
      showToast(confirmation);
      setIntroNote("");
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
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") {
        navigate(withReturnTo("/membership", "/dating"));
      } else {
        setError(err instanceof Error ? err.message : "Could not save that action");
      }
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

  async function reportAndBlock(userId: string, reason = "safety") {
    if (!user) {
      navigate("/login");
      return;
    }
    setError("");
    try {
      await api(`/api/dating/${userId}/report`, {
        method: "POST",
        body: JSON.stringify({
          reason,
          details: reason === "underage" ? "Reported as underage from Dating." : "Reported and blocked from Dating.",
          block: true,
        }),
      });
      setNotice(reason === "underage" ? "Reported for review and removed from Dating." : "Reported and blocked.");
      setProfiles((items) => items.filter((item) => item.userId !== userId));
      setLikes((items) => items.filter((item) => item.userId !== userId));
      setMatches((items) => items.filter((item) => item.userId !== userId));
      setExpanded(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not report that profile");
    }
  }

  async function unmatch(userId: string) {
    setError("");
    try {
      await api(`/api/dating/matches/${userId}/unmatch`, { method: "POST" });
      setMatches((items) => items.filter((item) => item.userId !== userId));
      setNotice("Unmatched.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unmatch");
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

  function toggleInterestedIn(gender: DatingGender) {
    setForm((currentForm) => ({
      ...currentForm,
      interestedIn: currentForm.interestedIn.includes(gender)
        ? currentForm.interestedIn.filter((item) => item !== gender)
        : [...currentForm.interestedIn, gender],
    }));
  }

  if (authLoading || !ageStatus) {
    return <div className="skeleton" style={{ minHeight: 280 }} />;
  }

  if (!ageStatus.verified) {
    return (
      <div className="age-gate" role="dialog" aria-label="Dating is 18+">
        <form className="card age-sheet" onSubmit={(e) => void submitAge(e)}>
          <p className="badge">18+ only</p>
          <h1>Dating is for adults</h1>
          <p className="muted">{DATING_AGE_RESTRICTED_MESSAGE}</p>
          {error ? <div className="error">{error}</div> : null}
          {ageStatus?.restricted ? <div className="error">This account cannot use Dating.</div> : null}
          {!user ? (
            <Link className="btn" to="/login">Sign in to continue</Link>
          ) : (
            <>
              <label className="field">Date of birth
                <input required type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
              </label>
              <label className="row">
                <input type="checkbox" checked={confirm18} onChange={(e) => setConfirm18(e.target.checked)} />
                I confirm I am 18 or older.
              </label>
              <button className="btn" type="submit">Continue to Dating</button>
            </>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="dating-app">
      <RoyalPageCrest crest="/ornaments/crest-dating.png" title="Dating" subtitle="Meet local people for coffee, dinner, and conversation." />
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
        <div className="dating-icon-row">
          {tab === "discover" && (
            <button
              className="dating-icon-btn"
              type="button"
              aria-label="Filter profiles"
              onClick={() => {
                setDraftFilters(filters);
                setFiltersOpen(true);
              }}
            >
              Filter{activeFilterCount ? <span className="filter-count">{activeFilterCount}</span> : null}
            </button>
          )}
          {tab === "discover" && (
            <button
              className="dating-icon-btn"
              type="button"
              aria-label={view === "deck" ? "Show grid" : "Show deck"}
              onClick={() => setView(view === "deck" ? "grid" : "deck")}
            >
              {view === "deck" ? "Grid" : "Deck"}
            </button>
          )}
          <button
            className="dating-icon-btn dating-profile-btn"
            type="button"
            aria-label={!profileLoaded ? "Profile" : mine ? "Edit profile" : "Create profile"}
            onClick={() => (user ? setEditing((value) => !value) : navigate("/login"))}
          >
            {!profileLoaded ? "Profile" : mine ? "Edit" : "Create"}
          </button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      {user && !user.verifiedBadge && !verifyPromptDismissed ? (
        <div className="dating-verify-prompt">
          <div>
            <p className="showcase-kicker">Stand out on Dating</p>
            <strong>Get Verified with a free Quick Selfie</strong>
            <p className="muted">A gold Verified crest helps matches trust your profile. Submit a free selfie; an admin reviews it before the badge appears.</p>
          </div>
          <div className="row">
            <Link className="btn gold" to={verificationHref("/dating")}>Get Verified</Link>
            <button
              className="btn secondary"
              type="button"
              onClick={() => {
                sessionStorage.setItem("bunny_dating_verify_prompt", "1");
                setVerifyPromptDismissed(true);
              }}
            >
              Not now
            </button>
          </div>
        </div>
      ) : null}
      {user?.verifiedBadge ? (
        <div className="dating-verify-status">
          <span className="badge verified">Verified</span>
          <span className="muted">Your Dating profile shows the gold Verified crest.</span>
        </div>
      ) : null}
      {profileLoaded && user && mine && needsGenderSetup ? (
        <div className="card dating-gender-setup" role="status">
          <p className="badge gold">Finish your Dating profile</p>
          <h2>Confirm your gender and who you want to meet</h2>
          <p className="muted">
            Dating now matches both ways. Choose “I am a” and “Interested in” so we only show people who are also interested in you.
            {mine.lookingFor ? ` Your previous Looking for note was “${mine.lookingFor}”. Please confirm the matching preferences below.` : ""}
          </p>
          <button className="btn" type="button" onClick={() => { setEditing(true); setBuilderStep(0); }}>
            Choose gender and preferences
          </button>
        </div>
      ) : null}
      {!datingActive ? (
        <div className="notice">Dating activity is paused right now. You can still browse, but new profiles, likes, and matches are temporarily unavailable.</div>
      ) : null}
      {filtersOpen ? (
        <div className="filter-drawer" role="dialog" aria-label="Dating filters">
          <form
            className="filter-sheet"
            onSubmit={(e) => {
              e.preventDefault();
              setFilters(draftFilters);
              setFiltersOpen(false);
              void load(draftFilters).catch((err) => setError(err.message));
            }}
          >
            <div className="spread">
              <h2>Filters</h2>
              <button className="btn secondary" type="button" onClick={() => setFiltersOpen(false)}>Close</button>
            </div>
            <div className="marketplace-pills">
              {DATING_INTENT_TAGS.map((tag) => (
                <button key={tag} type="button" className={draftFilters.intent === tag ? "active" : ""} onClick={() => setDraftFilters({ ...draftFilters, intent: draftFilters.intent === tag ? "" : tag })}>{tag}</button>
              ))}
              <button type="button" className={draftFilters.verified ? "active" : ""} onClick={() => setDraftFilters({ ...draftFilters, verified: !draftFilters.verified })}>Verified</button>
              <button type="button" className={draftFilters.activeRecently ? "active" : ""} onClick={() => setDraftFilters({ ...draftFilters, activeRecently: !draftFilters.activeRecently })}>Active recently</button>
            </div>
            <label className="field">Minimum age<input type="number" min={18} max={99} value={draftFilters.minAge} onChange={(e) => setDraftFilters({ ...draftFilters, minAge: e.target.value })} /></label>
            <label className="field">Maximum age<input type="number" min={18} max={99} value={draftFilters.maxAge} onChange={(e) => setDraftFilters({ ...draftFilters, maxAge: e.target.value })} /></label>
            <label className="field">Intent
              <select value={draftFilters.intent} onChange={(e) => setDraftFilters({ ...draftFilters, intent: e.target.value })}>
                <option value="">Any intent</option>
                {DATING_INTENT_TAGS.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
              </select>
            </label>
            <label className="row"><input type="checkbox" checked={draftFilters.verified} onChange={(e) => setDraftFilters({ ...draftFilters, verified: e.target.checked })} /> Verified only</label>
            {user && !user.verifiedBadge ? (
              <p className="dating-verify-inline">
                Not verified yet? <Link to={verificationHref("/dating")}>Verify now →</Link>
              </p>
            ) : null}
            <label className="row"><input type="checkbox" checked={draftFilters.activeRecently} onChange={(e) => setDraftFilters({ ...draftFilters, activeRecently: e.target.checked })} /> Active recently</label>
            <div className="field">
              <span>Country</span>
              <CountrySelect value={draftFilters.country} onChange={(country) => setDraftFilters({ ...draftFilters, country })} allowEmpty />
            </div>
            <label className="field">City<input value={draftFilters.city} onChange={(e) => setDraftFilters({ ...draftFilters, city: e.target.value })} /></label>
            <label className="field">County<input value={draftFilters.county} onChange={(e) => setDraftFilters({ ...draftFilters, county: e.target.value })} /></label>
            <LocationDiscoverControls />
            <div className="row">
              <button className="btn" type="submit">Show {previewCount ?? "…"} profiles</button>
              <button
                className="btn secondary"
                type="button"
                onClick={() => {
                  setDraftFilters(emptyFilters);
                  setFilters(emptyFilters);
                  setFiltersOpen(false);
                  void load(emptyFilters).catch((err) => setError(err.message));
                }}
              >
                Clear all
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {matchProfile ? (
        <div className="match-modal" role="dialog" aria-label="It's a match">
          <div className="match-sheet card">
            <p className="badge">It's a match</p>
            <h2>You and {matchProfile.name} liked each other</h2>
            <p className="muted">This match never expires. Viewing is free. Sending messages uses $0.99 USD/month + applicable taxes.</p>
            <div className="marketplace-pills">
              {["Coffee this weekend?", "What are you up to tonight?", "Want to swap favorite spots?"].map((chip) => (
                <button key={chip} type="button" onClick={() => navigate(`/dating/chat/${matchProfile.userId}?starter=${encodeURIComponent(chip)}`)}>{chip}</button>
              ))}
            </div>
            <div className="row">
              <button className="btn" type="button" onClick={() => openChat(matchProfile.userId)}>Message</button>
              <button className="btn secondary" type="button" onClick={() => setMatchProfile(null)}>Keep browsing</button>
            </div>
          </div>
        </div>
      ) : null}

      {profileLoaded && user && !mine && !editing ? (
        <div className="card dating-builder">
          <p className="badge gold">Profile builder</p>
          <h2>Build your Dating profile</h2>
          <p className="muted">Intent, photos, and a prompt card first. Then preview before you enter Discover.</p>
          <button className="btn" type="button" onClick={() => { setEditing(true); setBuilderStep(0); }}>Start profile builder</button>
        </div>
      ) : null}

      {editing && (
        <form className="card dating-editor" onSubmit={(e) => void saveProfile(e)}>
          <div className="mode-switch" role="tablist" aria-label="Profile builder steps">
            {["Intent", "Photos", "Prompt", "Preview"].map((label, index) => (
              <button key={label} type="button" className={builderStep === index ? "active" : ""} onClick={() => setBuilderStep(index)}>{label}</button>
            ))}
          </div>
          <h2>{mine ? "Edit Dating profile" : "Create Dating profile"}</h2>
          <div className="dating-verify-editor">
            {user?.verifiedBadge ? (
              <span className="badge verified">Verified</span>
            ) : (
              <>
                <span className="muted">Not verified yet</span>
                <Link className="btn gold" to={verificationHref("/dating")}>Get Verified</Link>
              </>
            )}
          </div>
          <p className="muted">{DATING_PHOTO_GUIDELINES}</p>
          <ContactInfoWarning dating values={[user?.name, form.bio, form.interests, form.lookingFor, form.promptQuestion, form.promptAnswer]} />
          <p className="muted">Age is calculated from your verified date of birth{ageStatus.age ? `: ${ageStatus.age}` : ""}.</p>
          {builderStep === 0 && (
            <>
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
              <fieldset className="field">
                <legend>I am a</legend>
                <div className="marketplace-pills" role="radiogroup" aria-label="I am a">
                  {DATING_GENDERS.map((gender) => (
                    <button
                      key={gender}
                      type="button"
                      className={form.gender === gender ? "active" : ""}
                      aria-pressed={form.gender === gender}
                      onClick={() => setForm({ ...form, gender })}
                    >
                      {DATING_GENDER_LABELS[gender]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="field">
                <legend>Interested in</legend>
                <div className="marketplace-pills" aria-label="Interested in">
                  {DATING_GENDERS.map((gender) => (
                    <button
                      key={gender}
                      type="button"
                      className={form.interestedIn.includes(gender) ? "active" : ""}
                      aria-pressed={form.interestedIn.includes(gender)}
                      onClick={() => toggleInterestedIn(gender)}
                    >
                      {DATING_INTERESTED_IN_LABELS[gender]}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={form.interestedIn.length === DATING_GENDERS.length ? "active" : ""}
                    onClick={() => setForm({ ...form, interestedIn: [...DATING_GENDERS] })}
                  >
                    Everyone
                  </button>
                </div>
              </fieldset>
              <label className="field">Looking for<input value={form.lookingFor} onChange={(e) => setForm({ ...form, lookingFor: e.target.value })} /></label>
              <div className="filters">
                <div className="field">
                  <span id="dating-country-label">Country</span>
                  <CountrySelect labelledBy="dating-country-label" value={form.country} onChange={(next) => setForm({ ...form, country: next })} />
                </div>
                <label className="field">City<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
                <label className="field">County<input value={form.county} onChange={(e) => setForm({ ...form, county: e.target.value })} /></label>
              </div>
              <UseCurrentLocationButton
                active={form.latitude != null && form.longitude != null}
                onLocated={(coords) => setForm({ ...form, latitude: coords.latitude, longitude: coords.longitude })}
                onCleared={() => setForm({ ...form, latitude: null, longitude: null })}
              />
            </>
          )}
          {builderStep === 2 && (
            <>
              <label className="field">Conversation prompt<input value={form.promptQuestion} onChange={(e) => setForm({ ...form, promptQuestion: e.target.value })} /></label>
              <label className="field">Prompt answer<textarea value={form.promptAnswer} onChange={(e) => setForm({ ...form, promptAnswer: e.target.value })} /></label>
            </>
          )}
          {builderStep === 3 && (
            <article className="dating-deck-card open">
              <DatingPhotoCarousel photos={mine?.photos || []} alt="Profile preview" name={user?.name || "You"} tall />
              <div className="dating-details">
                <h2>{user?.name}{ageStatus.age ? `, ${ageStatus.age}` : ""}</h2>
                <p>{form.bio}</p>
                {form.promptAnswer ? <div className="dating-prompt"><strong>{form.promptQuestion}</strong><p>{form.promptAnswer}</p></div> : null}
                <div className="row">{form.intentTags.map((tag) => <span key={tag} className="dating-intent">{tag}</span>)}</div>
              </div>
            </article>
          )}
          <div className="row">
            <button className="btn" type="submit">Save profile</button>
            {mine ? (
              <button
                className="btn danger"
                type="button"
                onClick={() => {
                  void api("/api/dating/me", { method: "DELETE" })
                    .then(() => {
                      setMine(null);
                      setEditing(false);
                      setNotice("Dating profile deleted.");
                      return load();
                    })
                    .catch((err) => setError(err instanceof Error ? err.message : "Could not delete Dating profile"));
                }}
              >
                Delete Dating profile
              </button>
            ) : null}
          </div>
          {mine && builderStep === 1 && (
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
                    <DatingPhotoCarousel photos={[photo]} alt="Dating profile" name={mine.name} />
                    <div className="row">
                      <button className="btn secondary" type="button" onClick={() => void api(`/api/dating/me/photos/${photo.id}`, { method: "PATCH", body: JSON.stringify({ direction: "up" }) }).then(() => load())}>Move up</button>
                      <button className="btn secondary" type="button" onClick={() => void api(`/api/dating/me/photos/${photo.id}`, { method: "PATCH", body: JSON.stringify({ direction: "down" }) }).then(() => load())}>Move down</button>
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
          {!mine && builderStep === 1 ? <p className="muted">Save your profile first, then upload photos.</p> : null}
          <div className="row">
            {builderStep > 0 ? <button className="btn secondary" type="button" onClick={() => setBuilderStep((step) => step - 1)}>Back</button> : null}
            {builderStep < 3 ? <button className="btn secondary" type="button" onClick={() => setBuilderStep((step) => step + 1)}>Next</button> : null}
          </div>
        </form>
      )}

      {loading ? <div className="skeleton" style={{ minHeight: 280 }} /> : null}

      {tab === "discover" && !loading && needsGenderSetup ? (
        <p className="muted">Discover stays hidden until you confirm your gender and who you are interested in.</p>
      ) : null}

      {tab === "discover" && !loading && !needsGenderSetup && (
        <>
          {view === "deck" && current && (
            <div className="dating-deck">
              <div className="dating-stack">
                {profiles[1] && (
                  <article className="dating-deck-card peek" aria-hidden="true">
                    <DatingPhotoCarousel photos={profiles[1].photos} alt="" name={profiles[1].name} tall />
                  </article>
                )}
                <DatingSwipeCard disabled={busyAction} onLike={() => void act("interested")} onPass={() => void act("pass")}>
                <article className={`dating-deck-card ${expanded ? "open" : ""} ${swipe === "like" ? "swipe-like" : ""} ${swipe === "pass" ? "swipe-pass" : ""}`}>
                  {feedback ? <div className={`dating-feedback ${swipe}`}>{feedback}</div> : null}
                  <div className="dating-card-media">
                    <DatingPhotoCarousel
                      photos={current.photos}
                      alt={`${current.name} Dating photos`}
                      name={current.name}
                      tall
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
                        <DistancePill miles={current.distanceMiles} />
                      </div>
                      <div className="row">
                        {current.intentTags.slice(0, 2).map((tag) => <span key={tag} className="dating-intent">{tag}</span>)}
                      </div>
                      <span className="dating-expand-hint">{expanded ? "Hide details" : "Tap for bio and prompts"}</span>
                    </button>
                  </div>
                  <div className={`dating-details ${expanded ? "open" : ""}`}>
                    {current.promptAnswer ? (
                      <div className="dating-prompt">
                        <strong>{current.promptQuestion || "A perfect Sunday looks like"}</strong>
                        <p>{current.promptAnswer}</p>
                      </div>
                    ) : null}
                    {expanded ? (
                      <>
                        <p>{current.bio}</p>
                        {current.lookingFor ? <p><strong>Looking for:</strong> {current.lookingFor}</p> : null}
                        <div className="row">
                          {current.intentTags.map((tag) => <span key={tag} className="dating-intent">{tag}</span>)}
                          {current.interests.map((interest) => <span key={interest} className="badge">{interest}</span>)}
                        </div>
                        <Link className="btn secondary" to={`/dating/${current.userId}`}>View profile</Link>
                        <div className="row">
                          <button className="btn danger" type="button" onClick={() => void reportAndBlock(current.userId)}>Report & Block</button>
                          <button className="btn secondary" type="button" onClick={() => void reportAndBlock(current.userId, "underage")}>Report underage user</button>
                        </div>
                        {user?.membershipActive ? (
                          <label className="field dating-note-field">Optional intro note
                            <input maxLength={DATING_INTRO_NOTE_MAX} value={introNote} onChange={(e) => setIntroNote(e.target.value)} placeholder="A short, respectful hello" />
                          </label>
                        ) : (
                          <p className="muted">Plain likes and Rewind stay free. Intro notes and messages use $0.99 USD/month + applicable taxes.</p>
                        )}
                      </>
                    ) : null}
                  </div>
                </article>
                </DatingSwipeCard>
              </div>
              <div className="dating-dock">
                <button type="button" className="dating-dock-btn rewind" onClick={() => void rewind()} aria-label="Rewind last pass" title="Rewind last pass">↺</button>
                <button type="button" className="dating-dock-btn pass" disabled={busyAction} onClick={() => void act("pass")} aria-label="Pass" title="Pass">✕</button>
                <button type="button" className="dating-dock-btn like" disabled={busyAction} onClick={() => void act("interested")} aria-label="Like" title="Like">
                  <img src="/ornaments/heart-crest.png" alt="" />
                </button>
                <button type="button" className="dating-dock-btn report" onClick={() => current && void reportAndBlock(current.userId)} aria-label="Report and block" title="Report & Block">⚑</button>
              </div>
              <p className="dating-hint">← Pass · → Like · Z Rewind · Matches never expire</p>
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
                  onReportUnderage={() => void reportAndBlock(profile.userId, "underage")}
                />
              ))}
            </div>
          )}
          {profiles.length === 0 && (
            <div className="empty-state">
              <h2>{activeFilterCount ? "No profiles match those filters" : "No profiles nearby yet"}</h2>
              <p className="muted">{activeFilterCount ? "Clear filters or check back soon for new people nearby." : "Check back soon, or open Likes You to see who already liked you."}</p>
              {activeFilterCount ? (
                <button className="btn" type="button" onClick={() => { setFilters(emptyFilters); setDraftFilters(emptyFilters); void load(emptyFilters); }}>Clear filters</button>
              ) : (
                <button className="btn" type="button" onClick={() => setTab("likes")}>Open Likes You</button>
              )}
            </div>
          )}
        </>
      )}

      {tab === "likes" && (
        <section>
          <h2>Likes You</h2>
          <p className="muted">Every like is visible. Nothing is blurred. Rewind stays free. Messaging uses a clear $0.99 USD/month + applicable taxes membership.</p>
          <div className="dating-grid">
            {likes.map((profile) => (
              <DatingGridCard
                key={profile.id}
                profile={profile}
                onOpen={() => navigate(`/dating/${profile.userId}`)}
                onLike={() => void act("interested", profile)}
                onPass={() => void act("pass", profile)}
                onReport={() => void reportAndBlock(profile.userId)}
                onReportUnderage={() => void reportAndBlock(profile.userId, "underage")}
              />
            ))}
          </div>
          {likes.length === 0 && (
            <div className="empty-state">
              <h2>No likes yet</h2>
              <p className="muted">Keep discovering people nearby.</p>
              <button className="btn" type="button" onClick={() => setTab("discover")}>Open Discover</button>
            </div>
          )}
        </section>
      )}

      {tab === "matches" && (
        <section>
          <h2>Matches</h2>
          <p className="muted">Mutual likes open a private chat that never expires. Viewing the room is free. Sending messages uses $0.99 USD/month + applicable taxes.</p>
          <div className="pill-search match-search">
            <input aria-label="Search matches" placeholder="Search matches" value={matchQuery} onChange={(e) => setMatchQuery(e.target.value)} />
          </div>
          <div className="marketplace-pills">
            <button type="button" className={matchFilter === "all" ? "active" : ""} onClick={() => setMatchFilter("all")}>All</button>
            <button type="button" className={matchFilter === "start" ? "active" : ""} onClick={() => setMatchFilter("start")}>Start chat</button>
            <button type="button" className={matchFilter === "your-turn" ? "active" : ""} onClick={() => setMatchFilter("your-turn")}>Your turn</button>
          </div>
          <div className="dating-grid">
            {matches.filter((profile) => {
              const hay = `${profile.name} ${profile.city} ${profile.introNote || ""}`.toLowerCase();
              if (matchQuery && !hay.includes(matchQuery.toLowerCase())) return false;
              const meta = chatMeta[profile.userId];
              if (matchFilter === "start") return !meta?.hasMessages;
              if (matchFilter === "your-turn") return Boolean(meta?.lastSenderId && meta.lastSenderId !== user?.id);
              return true;
            }).map((profile) => (
              <article key={profile.id} className="dating-grid-card">
                <DatingPhotoCarousel photos={profile.photos} alt={`${profile.name} Dating photos`} name={profile.name} />
                <div className="dating-card-body">
                  <h2>{profile.name}{profile.age ? `, ${profile.age}` : ""}</h2>
                  {profile.introNote ? <p><strong>Intro note:</strong> {profile.introNote}</p> : null}
                  <div className="row">
                    <Link className="btn secondary" to={`/dating/${profile.userId}`}>View profile</Link>
                    <button className="btn" type="button" onClick={() => openChat(profile.userId)}>Open Private Chat</button>
                    <button className="btn secondary" type="button" onClick={() => void unmatch(profile.userId)}>Unmatch</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {matches.length === 0 && (
            <div className="empty-state">
              <h2>No matches yet</h2>
              <p className="muted">Like someone who already liked you to open a private chat.</p>
              <button className="btn" type="button" onClick={() => setTab("discover")}>Start discovering</button>
            </div>
          )}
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
  onReportUnderage,
}: {
  profile: DatingProfileDto;
  onOpen: () => void;
  onLike: () => void;
  onPass: () => void;
  onReport: () => void;
  onReportUnderage: () => void;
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
          <DistancePill miles={profile.distanceMiles} />
        </p>
        {profile.intentTags[0] ? <span className="dating-intent">{profile.intentTags[0]}</span> : null}
        {profile.introNote ? <p><strong>Intro note:</strong> {profile.introNote}</p> : null}
        <div className="row">
          <button className="btn" type="button" onClick={onLike}>Like</button>
          <button className="btn secondary" type="button" onClick={onPass}>Pass</button>
          <button className="btn danger" type="button" onClick={onReport}>Report & Block</button>
          <button className="btn secondary" type="button" onClick={onReportUnderage}>Report underage user</button>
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
  const [gated, setGated] = useState(false);

  useEffect(() => {
    api<{ verified: boolean }>("/api/dating/age-status")
      .then((status) => {
        if (!status.verified) {
          setGated(true);
          return;
        }
        return api<{ profile: DatingProfileDto }>(`/api/dating/${userId}`).then((data) => setProfile(data.profile));
      })
      .catch((err) => setError(err.message));
  }, [userId]);

  if (gated) return <p className="muted"><Link to="/dating">Confirm you are 18+ to view Dating profiles.</Link></p>;
  if (error) return <div className="error">{error}</div>;
  if (!profile) return <div className="skeleton" style={{ minHeight: 280 }} />;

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
        {profile.promptAnswer ? (
          <div className="dating-prompt">
            <strong>{profile.promptQuestion || "Prompt"}</strong>
            <p>{profile.promptAnswer}</p>
          </div>
        ) : null}
        {profile.introNote ? <p><strong>Intro note:</strong> {profile.introNote}</p> : null}
        <div className="row">
          {profile.intentTags.map((tag) => <span key={tag} className="dating-intent">{tag}</span>)}
          {profile.interests.map((interest) => <span key={interest} className="badge">{interest}</span>)}
        </div>
        {user?.membershipActive ? (
          <label className="field">Optional intro note
            <input maxLength={DATING_INTRO_NOTE_MAX} value={introNote} onChange={(e) => setIntroNote(e.target.value)} />
          </label>
        ) : (
          <p className="muted">Intro notes use membership. Plain likes stay free.</p>
        )}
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
              void api<{ matched: boolean }>(`/api/dating/${profile.userId}/interested`, { method: "POST", body: JSON.stringify({ introNote: user.membershipActive ? introNote : "" }) })
                .then((data) => navigate(data.matched ? `/dating/chat/${profile.userId}` : "/dating"));
            }}
          >
            Like
          </button>
          <button className="btn secondary" type="button" onClick={() => user ? void api(`/api/dating/${profile.userId}/pass`, { method: "POST" }).then(() => navigate("/dating")) : navigate("/login")}>Pass</button>
          {profile.matched ? (
            <>
              <button className="btn secondary" type="button" onClick={() => user ? navigate(`/dating/chat/${profile.userId}`) : navigate("/login")}>Open Private Chat</button>
              <button className="btn secondary" type="button" onClick={() => user ? void api(`/api/dating/matches/${profile.userId}/unmatch`, { method: "POST" }).then(() => navigate("/dating")) : navigate("/login")}>Unmatch</button>
            </>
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
          <button
            className="btn secondary"
            type="button"
            onClick={() => {
              if (!user) {
                navigate("/login");
                return;
              }
              void api(`/api/dating/${profile.userId}/report`, {
                method: "POST",
                body: JSON.stringify({ reason: "underage", details: "Reported as underage from Dating.", block: true }),
              }).then(() => navigate("/dating"));
            }}
          >
            Report underage user
          </button>
        </div>
      </div>
    </article>
  );
}
