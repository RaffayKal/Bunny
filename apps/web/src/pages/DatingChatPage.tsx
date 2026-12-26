import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DATING_CHAT_MEMBERSHIP_NOTE, datingContactInfoError, prohibitedServicesError, type DatingChatDto } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { DatingPhotoCarousel } from "../components/DatingPhotoCarousel";
import { RoyalMember } from "../components/RoyalChrome";
import { useLiveReload } from "../lib/liveSync";

export function DatingChatPage() {
  const { userId } = useParams();
  const [params] = useSearchParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [chat, setChat] = useState<DatingChatDto | null>(null);
  const [body, setBody] = useState(params.get("starter") || "");
  const [error, setError] = useState("");

  async function load() {
    if (!userId) return;
    const status = await api<{ verified: boolean }>("/api/dating/age-status");
    if (!status.verified) {
      navigate("/dating");
      return;
    }
    const data = await api<{ chat: DatingChatDto }>(`/api/dating/chats/${userId}`);
    setChat(data.chat);
  }

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate("/login");
      return;
    }
    void load().catch((err) => setError(err instanceof Error ? err.message : "Could not load this private chat"));
  }, [loading, user?.id, userId]);

  useLiveReload(() => {
    if (loading || !user) return;
    void load().catch((err) => setError(err instanceof Error ? err.message : "Could not load this private chat"));
  });

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!userId || !chat?.canSend) return;
    const blocked = datingContactInfoError(body) || prohibitedServicesError(body);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    try {
      await api(`/api/dating/chats/${userId}/messages`, { method: "POST", body: JSON.stringify({ body }) });
      setBody("");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Could not send that message");
      }
    }
  }

  async function unmatch() {
    if (!chat) return;
    await api(`/api/dating/matches/${chat.otherUser.userId}/unmatch`, { method: "POST" });
    navigate("/dating");
  }

  async function reportUnderage() {
    if (!chat) return;
    await api(`/api/dating/${chat.otherUser.userId}/report`, {
      method: "POST",
      body: JSON.stringify({ reason: "underage", details: "Reported as underage from Dating chat.", block: true }),
    });
    navigate("/dating");
  }

  if (loading) return <div className="skeleton" style={{ minHeight: 240 }} />;
  if (error && !chat) return <div className="error">{error}</div>;
  if (!chat) return <div className="skeleton" style={{ minHeight: 240 }} />;

  return (
    <div className="dating-chat-room card">
      <p className="muted"><Link to="/dating">Back to Dating</Link></p>
      <div className="spread">
        <div className="royal-seller-card">
          <RoyalMember name={chat.otherUser.name} />
          <div>
            <h1>Private chat with {chat.otherUser.name}</h1>
            <p className="muted">This match stays in Dating. It is not a job booking.</p>
          </div>
        </div>
        <div className="row">
          <Link className="btn secondary" to={`/dating/${chat.otherUser.userId}`}>View profile</Link>
          <button className="btn secondary" type="button" onClick={() => void unmatch()}>Unmatch</button>
          <button className="btn danger" type="button" onClick={() => {
            void api(`/api/dating/${chat.otherUser.userId}/report`, {
              method: "POST",
              body: JSON.stringify({ reason: "safety", details: "Reported and blocked from Dating chat.", block: true }),
            }).then(() => navigate("/dating"));
          }}>Report & Block</button>
          <button className="btn secondary" type="button" onClick={() => void reportUnderage()}>Report underage user</button>
        </div>
      </div>
      <DatingPhotoCarousel photos={chat.otherUser.photos} alt={`${chat.otherUser.name} Dating photos`} name={chat.otherUser.name} />
      {chat.otherUser.introNote ? <p><strong>Intro note:</strong> {chat.otherUser.introNote}</p> : null}
      <div className="chat dating-chat-log">
        {chat.messages.map((message) => (
          <div key={message.id} className={`bubble ${message.sender.id === user?.id ? "me" : ""}`}>
            <strong>{message.sender.name}</strong>
            <p>{message.body}</p>
          </div>
        ))}
        {chat.messages.length === 0 ? <p className="muted">Say hello when you are ready. You can read this room for free.</p> : null}
      </div>
      {chat.canSend ? (
        <div className="marketplace-pills">
          {["Coffee this weekend?", "What does a perfect Sunday look like for you?", "Want to swap favorite local spots?"].map((chip) => (
            <button key={chip} type="button" onClick={() => setBody(chip)}>{chip}</button>
          ))}
        </div>
      ) : null}
      {error ? <div className="error">{error}</div> : null}
      {!chat.canSend ? (
        <div className="locked-composer">
          <p className="muted">{DATING_CHAT_MEMBERSHIP_NOTE}</p>
          <Link className="btn" to={withReturnTo("/membership", `/dating/chat/${chat.otherUser.userId}`)}>
            Upgrade to message ($0.99 USD/month + applicable taxes)
          </Link>
        </div>
      ) : (
        <form className="stack" onSubmit={(e) => void send(e)}>
          <label className="field">Message
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Write a respectful hello" />
          </label>
          <ContactInfoWarning dating values={[body]} />
          <button className="btn" type="submit">Send message</button>
        </form>
      )}
    </div>
  );
}
