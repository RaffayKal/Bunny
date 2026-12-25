import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { datingContactInfoError, prohibitedServicesError, type DatingChatDto, type DatingMessageDto } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";
import { ContactInfoWarning } from "../components/ContactInfoWarning";

export function DatingChatPage() {
  const { userId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [chat, setChat] = useState<DatingChatDto | null>(null);
  const [messages, setMessages] = useState<DatingMessageDto[]>([]);
  const [canMessage, setCanMessage] = useState(false);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  async function load() {
    if (!userId) return;
    const data = await api<{ chat: DatingChatDto; messages: DatingMessageDto[]; canMessage: boolean }>(
      `/api/dating/chats/${userId}/messages`,
    );
    setChat(data.chat);
    setMessages(data.messages);
    setCanMessage(data.canMessage);
  }

  useEffect(() => {
    if (!user) return;
    void load().catch((err) => setError(err.message));
  }, [user?.id, userId]);

  if (!user) {
    return (
      <div className="card">
        <h1>Private Dating chat</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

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
      await api(`/api/dating/chats/${userId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      setBody("");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") {
        navigate(withReturnTo("/membership", `/dating/chat/${userId}`));
        return;
      }
      setError(err instanceof Error ? err.message : "Could not send that message");
    }
  }

  return (
    <div className="stack dating-chat-page">
      <div className="card">
        <p className="muted"><Link to="/dating">Back to Dating</Link></p>
        <h1>{chat ? `Private chat with ${chat.otherName}` : "Private Dating chat"}</h1>
        <p className="muted">This room is only for your Dating match. Hiring and bookings stay separate.</p>
        {chat?.introNote ? <p><strong>Intro note:</strong> {chat.introNote}</p> : null}
        {error && <div className="error">{error}</div>}
      </div>
      <div className="card">
        <div className="chat">
          {messages.map((message) => (
            <div key={message.id} className={`bubble ${message.sender.id === user.id ? "me" : ""}`}>
              <strong>{message.sender.name}</strong>
              <div>{message.body}</div>
            </div>
          ))}
          {messages.length === 0 && <p className="muted">No messages yet. Say hello when you are ready.</p>}
        </div>
        {canMessage ? (
          <form className="stack" onSubmit={(e) => void send(e)}>
            <label className="field">Message
              <textarea required value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
            <ContactInfoWarning dating values={[body]} />
            <button className="btn" type="submit">Send</button>
          </form>
        ) : (
          <div className="notice">
            <p>You can open this private chat now. Sending messages needs a Bunny membership ($0.99 USD/month + applicable taxes).</p>
            <Link className="btn" to={withReturnTo("/membership", `/dating/chat/${userId || ""}`)}>Upgrade to message</Link>
          </div>
        )}
      </div>
    </div>
  );
}
