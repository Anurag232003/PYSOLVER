import React, { useState, useCallback, useEffect, useRef } from 'react';
import { GenerateContentResponse, Chat } from "@google/genai";
import ChatInterface from './components/ChatInterface';
import InputArea from './components/InputArea';
import Sidebar from './components/Sidebar';
import { createChatSession, sendMessageStream } from './services/geminiService';
import { Message, Sender, Conversation } from './types';
import { Menu } from 'lucide-react';
import { getConversations, saveConversations, createConversation } from './services/storageService';

const App: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  
  // Keep track of the Gemini chat session instance
  const chatSessionRef = useRef<Chat | null>(null);

  // Load conversations on mount
  useEffect(() => {
    const storedConversations = getConversations();
    setConversations(storedConversations);
    
    // Default to new chat on load for cleaner start
    chatSessionRef.current = createChatSession();
  }, []);

  // Save conversations whenever they change
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  const handleNewChat = () => {
    setCurrentId(null);
    setMessages([]);
    chatSessionRef.current = createChatSession(); // Reset Gemini session
    setIsSidebarOpen(false); // Close sidebar on mobile if open
  };

  const handleSelectConversation = (id: string) => {
    const conversation = conversations.find(c => c.id === id);
    if (conversation) {
      setCurrentId(id);
      setMessages(conversation.messages);
      // Re-initialize Gemini session with the selected conversation's history
      chatSessionRef.current = createChatSession(conversation.messages);
      setIsSidebarOpen(false);
    }
  };

  const handleDeleteConversation = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newConversations = conversations.filter(c => c.id !== id);
    setConversations(newConversations);
    
    // If we deleted the current conversation, reset to new chat
    if (currentId === id) {
      handleNewChat();
    }
  };

  const handleRenameConversation = (id: string, newTitle: string) => {
    setConversations(prev => prev.map(c => 
      c.id === id ? { ...c, title: newTitle } : c
    ));
  };

  const handleSendMessage = useCallback(async (content: string) => {
    if (!chatSessionRef.current) {
        chatSessionRef.current = createChatSession();
    }

    // Add user message locally
    const userMsg: Message = {
      id: Date.now().toString(),
      sender: Sender.User,
      content,
      timestamp: Date.now(),
    };
    
    let updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setIsLoading(true);

    // If this is a new chat (no currentId), create a new conversation entry
    let activeId = currentId;
    let activeConversations = [...conversations];

    if (!activeId) {
      const newConv = createConversation(content);
      activeId = newConv.id;
      setCurrentId(activeId);
      activeConversations = [...activeConversations, newConv];
      setConversations(activeConversations);
    }

    // Update conversation immediately with user message
    setConversations(prev => prev.map(c => 
        c.id === activeId 
        ? { ...c, messages: updatedMessages, updatedAt: Date.now() }
        : c
    ));

    // Create placeholder for bot response
    const botMsgId = (Date.now() + 1).toString();
    const botMsg: Message = {
      id: botMsgId,
      sender: Sender.Bot,
      content: '',
      isStreaming: true,
      timestamp: Date.now(),
    };
    
    updatedMessages = [...updatedMessages, botMsg];
    setMessages(updatedMessages);

    try {
      const result = await sendMessageStream(chatSessionRef.current, content);
      
      let fullText = '';
      
      for await (const chunk of result) {
        const c = chunk as GenerateContentResponse;
        const text = c.text;
        if (text) {
          fullText += text;
          
          setMessages((prev) => {
             const newMsgs = prev.map((msg) =>
              msg.id === botMsgId
                ? { ...msg, content: fullText }
                : msg
            );
            return newMsgs;
          });
        }
      }

      // Finalize message and update conversation storage
      setMessages((prev) => {
        const finalMsgs = prev.map((msg) =>
          msg.id === botMsgId
            ? { ...msg, isStreaming: false }
            : msg
        );
        
        // Update the conversation in the global list with the full bot response
        setConversations(currConvs => currConvs.map(c => 
            c.id === activeId 
            ? { ...c, messages: finalMsgs, updatedAt: Date.now() }
            : c
        ));
        
        return finalMsgs;
      });

    } catch (error) {
      console.error("Error sending message:", error);
      setMessages((prev) => {
          const errorMsgs = prev.map((msg) =>
          msg.id === botMsgId
            ? { ...msg, content: "**Error**: Failed to generate response. Please try again.", isStreaming: false }
            : msg
        );
         // Update storage even on error so we don't lose the user message
         setConversations(currConvs => currConvs.map(c => 
            c.id === activeId 
            ? { ...c, messages: errorMsgs, updatedAt: Date.now() }
            : c
        ));
        return errorMsgs;
      });
    } finally {
      setIsLoading(false);
    }
  }, [messages, currentId, conversations]);

  return (
    <div className="flex h-screen bg-[#0d1117] text-gray-200 font-sans overflow-hidden">
      
      {/* Sidebar */}
      <Sidebar 
        conversations={conversations}
        currentId={currentId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onRenameConversation={handleRenameConversation}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#0d1117] h-full relative">
        {/* Header - now part of main content to handle mobile menu */}
        <header className="flex-none bg-gray-900 border-b border-gray-800 p-4 flex items-center gap-4">
             <button 
                onClick={() => setIsSidebarOpen(true)}
                className="md:hidden p-2 -ml-2 text-gray-400 hover:text-white rounded-lg hover:bg-gray-800"
             >
                <Menu size={24} />
             </button>
             <div className="md:hidden font-bold text-white">PySolver AI</div>
             <div className="hidden md:block text-sm text-gray-500">
                {currentId ? conversations.find(c => c.id === currentId)?.title : 'New Chat'}
             </div>
        </header>

        {/* Chat Area */}
        <main className="flex-1 flex flex-col overflow-hidden relative">
            <ChatInterface 
                messages={messages} 
                isLoading={isLoading} 
                onSendMessage={handleSendMessage}
            />
            
            {/* Input Area Overlay */}
            <div className="flex-none bg-gradient-to-t from-[#0d1117] via-[#0d1117] to-transparent pt-10">
                <InputArea onSendMessage={handleSendMessage} isLoading={isLoading} />
            </div>
        </main>
      </div>
    </div>
  );
};

export default App;