export enum Sender {
  User = 'user',
  Bot = 'bot',
}

export interface Message {
  id: string;
  sender: Sender;
  content: string;
  isStreaming?: boolean;
  timestamp: number;
}

export interface ChatState {
  messages: Message[];
  isLoading: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}