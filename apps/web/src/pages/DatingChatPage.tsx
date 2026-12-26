import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { DATING_CHAT_MEMBERSHIP_NOTE, datingContactInfoError, prohibitedServicesError, type DatingChatDto } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { DatingPhotoCarousel } from "../components/DatingPhotoCarousel";

export function DatingChatPage() {
  const { userId } = useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [chat, setChat] = useState<DatingChatDto | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [upgrade, setUpgrade] = useState(false);

  async function load() {
    if (!userId) return;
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

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!userId) return;
    const blocked = datingContactInfoError(body) || prohibitedServicesError(body);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    try {
      await api(`/api/dating/chats/${userId}/messages`, { method: "POST", body: JSON.stringify({ body }) });
      setBody("");
      setUpgrade(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") {
        setUpgrade(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Could not send that message");
      }
    }
  }

  if (loading) return <p>Loading private chat…</p>;
  if (error && !chat) return <div className="error">{error}</div>;
  if (!chat) return <p>Loading private chat…</p>;

  return (
    <div className="dating-chat-room card">
      <p className="muted"><Link to="/dating">Back to Dating</Link></p>
      <div className="spread">
        <div>
          <h1>Private chat with {chat.otherUser.name}</h1>
          <p className="muted">This match stays in Dating. It is not a job booking.</p>
        </div>
        <Link className="btn secondary" to={`/dating/${chat.otherUser.userId}`}>View profile</Link>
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
      {error ? <div className="error">{error}</div> : null}
      {upgrade || !chat.canSend ? (
        <div className="notice">
          {DATING_CHAT_MEMBERSHIP_NOTE}{" "}
          <Link to={withReturnTo("/membership", `/dating/chat/${chat.otherUser.userId}`)}>Activate membership</Link>
        </div>
      ) : null}
      <form className="stack" onSubmit={(e) => void send(e)}>
        <label className="field">Message
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Write a respectful hello" />
        </label>
        <ContactInfoWarning dating values={[body]} />
        <button className="btn" type="submit">Send message</button>
      </form>
    </div>
  );
}
