// HomePage.tsx
import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import healthGraphIcon from "../assets/health-graph.svg";
import { HealthMetricsPage } from "./HealthMetricsPage";
import { authService } from "./authService";
import { api } from "./api";

type ChatRole = "user" | "assistant";

interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  ts: number;
}

export const HomePage: React.FC = () => {
  // UI state
  const [showSettings, setShowSettings] = useState(false);
  const [showAccountDetails, setShowAccountDetails] = useState(false);
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);
  const [showChatHistory, setShowChatHistory] = useState(false);
  const [showUploadOptions, setShowUploadOptions] = useState(false);
  const [showHealthMetrics, setShowHealthMetrics] = useState(false);
  const [showNameInput, setShowNameInput] = useState(false);

  // user/account
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [accountCreatedDate, setAccountCreatedDate] = useState("");
  const [nameInput, setNameInput] = useState("");

  // input fields
  const [chatInput, setChatInput] = useState("");
  const [uploadedPdf, setUploadedPdf] = useState<File | null>(null);

  // loading states
  const [isLoading, setIsLoading] = useState(false); // general loading for chat
  const [uploading, setUploading] = useState(false); // specifically uploading/summarizing

  // document session
  const [currentDocId, setCurrentDocId] = useState<string | null>(null);
  const [currentDocName, setCurrentDocName] = useState<string | null>(null);

  // chat messages (single column chat)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // stored metrics for HealthMetrics page
  const [storedPdfMetrics, setStoredPdfMetrics] = useState<
    Array<{ pdfName: string; uploadDate: Date; metrics: Array<{ label: string; value: number | string; unit: string }> }>
  >([]);

  // chat history (persisted summary entries)
  const [chatHistory, setChatHistory] = useState<
    Array<{ id: string; query: string; pdfName?: string; timestamp: Date; summary?: string; pdfSummary?: string; textSummary?: string }>
  >([]);

  // refs
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const uploadOptionsRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const navigate = useNavigate();

  // load local chat history on mount
  useEffect(() => {
    const currentUserEmail = localStorage.getItem("currentUserEmail");
    if (currentUserEmail) {
      const storedHistory = localStorage.getItem(`chatHistory_${currentUserEmail}`);
      if (storedHistory) {
        try {
          const parsed = JSON.parse(storedHistory);
          const historyWithDates = parsed.map((item: any) => ({ ...item, timestamp: new Date(item.timestamp) }));
          setChatHistory(historyWithDates);
        } catch (err) {
          console.error("Failed to parse chat history", err);
        }
      }
    }
  }, []);

  // load user info
  useEffect(() => {
    const currentUserEmail = localStorage.getItem("currentUserEmail");
    if (currentUserEmail) {
      const user = authService.getCurrentUser(currentUserEmail);
      if (user) {
        setUserEmail(user.email || "");
        setAccountCreatedDate(user.accountCreatedDate || "");
        if (user.name) setUserName(user.name);
        else setShowNameInput(true);
      }
    }
  }, []);

  // click outside handlers for popups
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) setShowSettings(false);
      if (uploadOptionsRef.current && !uploadOptionsRef.current.contains(e.target as Node)) setShowUploadOptions(false);
    };
    if (showSettings || showUploadOptions) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showSettings, showUploadOptions]);

  // auto-scroll chat bottom when messages change
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const handleNameSubmit = () => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    const currentUserEmail = localStorage.getItem("currentUserEmail");
    if (currentUserEmail) {
      authService.updateUserName(currentUserEmail, trimmed);
    }
    setUserName(trimmed);
    setShowNameInput(false);
    setNameInput("");
  };

  const handleLogout = () => {
    navigate("/");
  };

  const handleNewChatSession = () => {
    // Clear session and chat messages (document-first requirement)
    setChatInput("");
    setUploadedPdf(null);
    setCurrentDocId(null);
    setCurrentDocName(null);
    setChatMessages([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setTimeout(() => chatInputRef.current?.focus(), 100);
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
    setShowUploadOptions(false);
  };

  // API helpers
  const uploadPdfToBackend = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const resp = await api.post("/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 400000,
    });
    return resp.data;
  };

  const askBackendChat = async (question: string, docId?: string | null) => {
    const payload: any = { question };
    if (docId) payload.doc_id = docId;
    const res = await api.post("/chat", payload, { timeout: 400000 });
    return res.data;
  };

  // File change (document-first flow)
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      alert("Please upload a PDF.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    // show selected file
    setUploadedPdf(file);
    setUploading(true);
    setIsLoading(true);

    try {
      const uploadResp = await uploadPdfToBackend(file);
      // backend contract: { ok: boolean, doc_id: string, pdf_name: string, summary?: string, extracted?: Array }
      if (!uploadResp || !uploadResp.ok) throw new Error("Upload failed");

      // use doc_id to enable chat
      setCurrentDocId(uploadResp.doc_id);
      setCurrentDocName(uploadResp.pdf_name || file.name);

      // append PDF summary as an assistant message (document-first)
      const summaryText = uploadResp.summary ?? "Summary not available.";
      const assistantMsg: ChatMessage = { id: `a-${Date.now()}`, role: "assistant", text: summaryText, ts: Date.now() };
      setChatMessages((prev) => [...prev, assistantMsg]);

      // store extracted metrics for HealthMetrics page
      if (Array.isArray(uploadResp.extracted) && uploadResp.extracted.length > 0) {
        const metricsForUi = uploadResp.extracted.map((m: any) => ({
          label: m.label || "Unknown",
          value: isNaN(Number(m.value)) ? m.value : Number(m.value),
          unit: m.unit ?? "",
        }));
        setStoredPdfMetrics((prev) => [
          ...prev,
          { pdfName: uploadResp.pdf_name || file.name, uploadDate: new Date(), metrics: metricsForUi },
        ]);
      }

      // persist a brief history entry for the upload
      const currentUserEmail = localStorage.getItem("currentUserEmail");
      const histEntry = {
        id: Date.now().toString(),
        query: "Uploaded PDF",
        pdfName: uploadResp.pdf_name || file.name,
        timestamp: new Date(),
        summary: (summaryText || "").substring(0, 150),
        pdfSummary: summaryText,
        textSummary: summaryText,
      };
      setChatHistory((prev) => {
        const updated = [histEntry, ...prev];
        if (currentUserEmail) localStorage.setItem(`chatHistory_${currentUserEmail}`, JSON.stringify(updated));
        return updated;
      });

      // focus input
      setTimeout(() => chatInputRef.current?.focus(), 150);
    } catch (err) {
      console.error("Upload error:", err);
      alert("Upload failed - check the console for details.");
      // cleanup on failure
      setUploadedPdf(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      setUploading(false);
      setIsLoading(false);
    }
  };

  const handleCameraClick = () => {
    console.log("Camera clicked");
    setShowUploadOptions(false);
  };

  // Chat send (queries after upload)
  const handleSendMessage = async () => {
    const trimmed = chatInput.trim();
    if (!trimmed) {
      // don't allow empty
      return;
    }

    // Must have a document first
    if (!currentDocId) {
      alert("Upload a PDF first to chat about it.");
      return;
    }

    // append user message immediately
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text: trimmed, ts: Date.now() };
    setChatMessages((prev) => [...prev, userMsg]);

    // clear input and call backend
    setChatInput("");
    setIsLoading(true);

    try {
      const resp = await askBackendChat(trimmed, currentDocId);
      if (!resp || !resp.ok) throw new Error("Chat request failed");

      const assistantText = resp.answer ?? resp.result ?? "";
      const assistantMsg: ChatMessage = { id: `a-${Date.now()}`, role: "assistant", text: assistantText, ts: Date.now() };
      setChatMessages((prev) => [...prev, assistantMsg]);

      // save brief history entry for the query
      const currentUserEmail = localStorage.getItem("currentUserEmail");
      const newConversation = {
        id: Date.now().toString(),
        query: trimmed,
        pdfName: currentDocName ?? undefined,
        timestamp: new Date(),
        summary: (assistantText || "").substring(0, 150) + (assistantText.length > 150 ? "..." : ""),
        pdfSummary: undefined,
        textSummary: assistantText,
      };
      setChatHistory((prev) => {
        const updated = [newConversation, ...prev];
        if (currentUserEmail) localStorage.setItem(`chatHistory_${currentUserEmail}`, JSON.stringify(updated));
        return updated;
      });
    } catch (err) {
      console.error("Chat error:", err);
      const errMsg: ChatMessage = { id: `e-${Date.now()}`, role: "assistant", text: "Sorry, something went wrong. Please try again.", ts: Date.now() };
      setChatMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  // End session (clears doc session and messages)
  const handleEndSession = () => {
    setCurrentDocId(null);
    setCurrentDocName(null);
    setChatMessages([]);
    setUploadedPdf(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setTimeout(() => chatInputRef.current?.focus(), 50);
  };

  // Minimal UI is preserved — bar moved to bottom of DOM (rendered after chat)
  return (
    <div className="home-root">
      <div className="home-canvas">
        {/* Sidebar unchanged */}
        <aside className={`home-sidebar ${isSidebarExpanded ? "home-sidebar-expanded" : ""}`} aria-label="Main navigation">
          <div className="home-sidebar-top">
            <button type="button" className="home-sidebar-device-button" aria-label="Toggle sidebar" onClick={() => setIsSidebarExpanded(!isSidebarExpanded)}>
              <div className="home-sidebar-device" aria-hidden="true" />
            </button>
          </div>

          <div className="home-sidebar-middle">
            <button type="button" className="home-sidebar-button" aria-label="New Chat" onClick={handleNewChatSession}>
              <span className="home-sidebar-icon-plus">+</span>
              {isSidebarExpanded && <span className="home-sidebar-button-text">New Chat</span>}
            </button>

            <button type="button" className={`home-sidebar-button ${showChatHistory ? "home-sidebar-button-active" : ""}`} aria-label="History" onClick={() => setShowChatHistory(!showChatHistory)}>
              <svg className="home-sidebar-icon home-sidebar-icon-chat" viewBox="0 0 512 512" aria-hidden="true">
                <path d="M96 96c-26.51 0-48 21.49-48 48v144c0 26.51 21.49 48 48 48h34.75L160 432l81.25-96H416c26.51 0 48-21.49 48-48V144c0-26.51-21.49-48-48-48H96z" fill="none" stroke="black" strokeWidth="40" strokeLinejoin="round" />
              </svg>
              {isSidebarExpanded && <span className="home-sidebar-button-text">History</span>}
            </button>

            <button type="button" className="home-sidebar-button" aria-label="Health in numbers" onClick={() => setShowHealthMetrics(true)}>
              <img src={healthGraphIcon} alt="Health in numbers" className="home-sidebar-icon home-sidebar-icon-health" aria-hidden="true" />
              {isSidebarExpanded && <span className="home-sidebar-button-text">Health in numbers</span>}
            </button>
          </div>

          <div className="home-sidebar-bottom" ref={settingsRef}>
            <button type="button" className="home-sidebar-button" aria-label="Settings" onClick={() => setShowSettings(!showSettings)}>
              <svg className="home-sidebar-icon home-sidebar-icon-settings" viewBox="0 0 512 512" aria-hidden="true">
                <path d="M256 176a80 80 0 1 0 80 80 80.24 80.24 0 0 0-80-80zm172.72 80a165.53 165.53..." fill="none" stroke="black" strokeWidth="32" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {isSidebarExpanded && <span className="home-sidebar-button-text">Settings</span>}
            </button>

            {showSettings && (
              <div className="home-settings-popup">
                <div className="home-settings-header"><h3 className="home-settings-title">Account Settings</h3></div>
                <div className="home-settings-content">
                  <button type="button" className="home-settings-item" onClick={() => { setShowAccountDetails(true); setShowSettings(false); }}>
                    <span className="home-settings-item-label">Account</span>
                  </button>
                  <div className="home-settings-divider" />
                  <button type="button" className="home-settings-item home-settings-item-logout" onClick={handleLogout}><span className="home-settings-item-label">Logout</span></button>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Chat History Panel (unchanged) */}
        {showChatHistory && (
          <aside className="home-chat-history-panel" aria-label="Chat History">
            <div className="home-chat-history-header">
              <h2 className="home-chat-history-title">Chat History</h2>
              <button type="button" className="home-chat-history-close" aria-label="Close history" onClick={() => setShowChatHistory(false)}>×</button>
            </div>
            <div className="home-chat-history-list">
              {chatHistory.length === 0 ? (
                <div className="home-chat-history-empty">
                  <p className="home-chat-history-empty-text">No conversations yet</p>
                  <p className="home-chat-history-empty-subtext">Upload a report and ask questions</p>
                </div>
              ) : (
                chatHistory.map((c) => (
                  <button key={c.id} type="button" className="home-chat-history-item" onClick={() => {
                    // load summary from history into chat (keeps messages cleared)
                    setChatMessages([]);
                    if (c.pdfSummary) {
                      setChatMessages([{ id: `a-h-${Date.now()}`, role: "assistant", text: c.pdfSummary, ts: Date.now() }]);
                    }
                    setCurrentDocName(c.pdfName || null);
                    setShowChatHistory(false);
                  }}>
                    <div className="home-chat-history-item-content">
                      <h3 className="home-chat-history-item-title">{c.query}</h3>
                      <p className="home-chat-history-item-preview">{c.summary || c.textSummary}</p>
                      <span className="home-chat-history-item-time">{new Date(c.timestamp).toLocaleString()}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Main column: Header -> Chat area -> Rounded bar (moved to bottom) */}
        <main className="home-main" aria-label="Smart Summary">
          <header className="home-header">
            <h1 className="home-title">Smart Summary</h1>
            <p className="home-subtitle">{userName ? `Welcome, ${userName}!` : "Welcome!"}</p>
          </header>

          {/* Chat messages area (single column stacked) */}
          <section className="home-center" style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 180px)", gap: 12 }}>
            <div ref={chatScrollRef} className="home-chat-messages" style={{ overflowY: "auto", padding: 16, flex: 1 }}>
              {chatMessages.length === 0 ? (
                <div style={{ color: "#666", padding: 16 }}>No messages yet. Upload a PDF to start the conversation.</div>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} style={{ marginBottom: 12, display: "flex", flexDirection: "column", alignItems: m.role === "user" ? "flex-end" : "flex-start" }}>
                    <div style={{
                      maxWidth: "85%",
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: m.role === "user" ? "#DCF8C6" : "#F1F0F0",
                      color: "#111",
                      whiteSpace: "pre-wrap",
                    }}>
                      {m.text}
                    </div>
                    <div style={{ fontSize: 11, color: "#999", marginTop: 6 }}>{new Date(m.ts).toLocaleTimeString()}</div>
                  </div>
                ))
              )}
            </div>

            {/* The rounded control bar — moved here below the chat area.
                Keep visual styles in your CSS; only its placement and behavior changed. */}
            <div className="home-input-shell" style={{ padding: "12px 16px", borderTop: "1px solid #eee", background: "transparent" }}>
              <div className="home-input-outer">
                <div className="home-input-inner" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {/* Left + upload */}
                  <div className="home-input-upload-wrapper" ref={uploadOptionsRef} style={{ display: "flex", alignItems: "center" }}>
                    <button type="button" className="home-input-circle home-input-circle-left" aria-label="Upload options" onClick={() => setShowUploadOptions(!showUploadOptions)}>+</button>
                    {showUploadOptions && (
                      <div className="home-upload-options-popup">
                        <button type="button" className="home-upload-option" onClick={handleUploadClick}>
                          <span className="home-upload-option-icon">📄</span>
                          <span className="home-upload-option-text">Upload PDF</span>
                        </button>
                        <button type="button" className="home-upload-option" onClick={handleCameraClick}>
                          <span className="home-upload-option-icon">📷</span>
                          <span className="home-upload-option-text">Camera</span>
                        </button>
                      </div>
                    )}
                    <input ref={fileInputRef} type="file" accept=".pdf,application/pdf" style={{ display: "none" }} onChange={handleFileChange} />
                  </div>

                  {/* Input content */}
                  <div style={{ flex: 1 }}>
                    {/* Active document indicator (small, above input) */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      {currentDocName ? (
                        <>
                          <span style={{ color: "#444", fontSize: 13 }}>Context:</span>
                          <span title={currentDocName} style={{ fontWeight: 600 }}>{currentDocName.length > 30 ? currentDocName.substring(0, 30) + "..." : currentDocName}</span>
                          <button onClick={handleEndSession} style={{ marginLeft: "auto", fontSize: 12 }}>End</button>
                        </>
                      ) : uploadedPdf ? (
                        <div style={{ color: "#666", fontSize: 13 }}>{uploading ? "Uploading..." : `Ready to upload: ${uploadedPdf.name}`}</div>
                      ) : (
                        <div style={{ color: "#666", fontSize: 13 }}>No document active</div>
                      )}
                    </div>

                    {/* The actual text input */}
                    <input
                      ref={chatInputRef}
                      type="text"
                      className="home-input-body"
                      placeholder={
                        !currentDocId ? (uploading ? "Processing…" : "Upload a PDF to start the conversation.") :
                        isLoading ? "Processing…" :
                        "Ask a question about the uploaded PDF..."
                      }
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      disabled={uploading}
                      style={{ width: "100%", padding: "10px 12px", borderRadius: 12, border: "1px solid #ddd" }}
                    />
                  </div>

                  {/* Processing badge (small) */}
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                    {uploading && (
                      <div style={{ fontSize: 12, color: "#fff", background: "#333", padding: "4px 8px", borderRadius: 12 }}>Processing…</div>
                    )}

                    {/* Send button — disabled until doc_id exists */}
                    <button
                      type="button"
                      className="home-input-circle home-input-circle-right"
                      aria-label="Send"
                      onClick={handleSendMessage}
                      disabled={!currentDocId || isLoading || !chatInput.trim()}
                      style={{ opacity: (!currentDocId || isLoading) ? 0.6 : 1 }}
                    >
                      ↑
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>

        {/* Account modal */}
        {showAccountDetails && (
          <div className="home-account-overlay">
            <div className="home-account-modal">
              <div className="home-account-header">
                <button type="button" className="home-account-back" onClick={() => setShowAccountDetails(false)} aria-label="Back to home">←</button>
                <h2 className="home-account-title">Account Details</h2>
              </div>
              <div className="home-account-content">
                <div className="home-account-section"><label className="home-account-label">Email</label><div className="home-account-value">{userEmail || "Not available"}</div></div>
                <div className="home-account-section"><label className="home-account-label">Name</label><div className="home-account-value">{userName || "Not set"}</div></div>
                <div className="home-account-section"><label className="home-account-label">Account Created</label><div className="home-account-value">{accountCreatedDate ? new Date(accountCreatedDate).toLocaleDateString() : "Not available"}</div></div>
                <div className="home-account-actions">
                  <button type="button" className="home-account-button" onClick={() => { console.log("Edit account"); }}>Edit Account</button>
                  <button type="button" className="home-account-button home-account-button-secondary" onClick={() => setShowAccountDetails(false)}>Close</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {showHealthMetrics && <HealthMetricsPage storedMetrics={storedPdfMetrics} onClose={() => setShowHealthMetrics(false)} />}

        {showNameInput && (
          <div className="name-input-overlay">
            <div className="name-input-modal">
              <h2 className="name-input-title">Welcome! What's your name?</h2>
              <div className="name-input-field-wrapper">
                <input type="text" className="name-input-field" placeholder="Enter your name" value={nameInput} onChange={(e) => setNameInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleNameSubmit(); }} autoFocus />
              </div>
              <div className="name-input-actions">
                <button type="button" onClick={handleNameSubmit} disabled={!nameInput.trim()}>Done!</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default HomePage;
