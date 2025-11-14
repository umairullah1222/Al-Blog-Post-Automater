import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, Blob as GenaiBlob, LiveSession } from "@google/genai";
import { MicIcon, StopCircleIcon, BotIcon, UserIcon, XCircleIcon } from './icons.tsx';
import Spinner from './Spinner.tsx';
import { useAppContext } from '../contexts/AppContext.tsx';

// --- Audio Encoding/Decoding Helpers ---
// Placed here as they are specific to this component and its dependencies

function encode(bytes: Uint8Array) {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

function createBlob(data: Float32Array): GenaiBlob {
  const l = data.length;
  const int16 = new Int16Array(l);
  for (let i = 0; i < l; i++) {
    int16[i] = data[i] * 32768;
  }
  return {
    data: encode(new Uint8Array(int16.buffer)),
    mimeType: 'audio/pcm;rate=16000',
  };
}

// --- Component ---

interface TranscriptItem {
    id: string;
    speaker: 'user' | 'model';
    text: string;
}

function LiveView() {
    const { currentUser } = useAppContext();
    const [isSessionActive, setIsSessionActive] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    
    // Transcription state
    const [history, setHistory] = useState<TranscriptItem[]>([]);
    const [currentInput, setCurrentInput] = useState('');
    const [currentOutput, setCurrentOutput] = useState('');
    
    // Refs for non-render state
    const sessionPromiseRef = useRef<Promise<LiveSession> | null>(null);
    const inputAudioContextRef = useRef<AudioContext | null>(null);
    const outputAudioContextRef = useRef<AudioContext | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
    const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
    
    // Refs for audio playback queue
    const nextStartTimeRef = useRef(0);
    const audioSourcesRef = useRef(new Set<AudioBufferSourceNode>());

    const transcriptEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [history, currentInput, currentOutput]);

    const handleStartSession = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        setHistory([]);
        setCurrentInput('');
        setCurrentOutput('');

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaStreamRef.current = stream;

            // FIX: Cast window to any to allow for vendor-prefixed webkitAudioContext
            inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            // FIX: Cast window to any to allow for vendor-prefixed webkitAudioContext
            outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

            sessionPromiseRef.current = ai.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-09-2025',
                callbacks: {
                    onopen: () => {
                        setIsLoading(false);
                        setIsSessionActive(true);
                        
                        // Start streaming microphone audio
                        const source = inputAudioContextRef.current!.createMediaStreamSource(stream);
                        mediaStreamSourceRef.current = source;
                        
                        const scriptProcessor = inputAudioContextRef.current!.createScriptProcessor(4096, 1, 1);
                        scriptProcessorRef.current = scriptProcessor;

                        scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                            const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                            const pcmBlob = createBlob(inputData);
                            sessionPromiseRef.current?.then((session) => {
                                session.sendRealtimeInput({ media: pcmBlob });
                            });
                        };
                        source.connect(scriptProcessor);
                        scriptProcessor.connect(inputAudioContextRef.current!.destination);
                    },
                    onmessage: async (message: LiveServerMessage) => {
                        // Handle transcriptions
                        if (message.serverContent?.inputTranscription) {
                            setCurrentInput(prev => prev + message.serverContent.inputTranscription.text);
                        }
                        if (message.serverContent?.outputTranscription) {
                            setCurrentOutput(prev => prev + message.serverContent.outputTranscription.text);
                        }
                        if (message.serverContent?.turnComplete) {
                            const finalInput = currentInput + (message.serverContent.inputTranscription?.text ?? '');
                            const finalOutput = currentOutput + (message.serverContent.outputTranscription?.text ?? '');
                            setHistory(prev => [
                                ...prev,
                                { id: `user-${Date.now()}`, speaker: 'user', text: finalInput },
                                { id: `model-${Date.now()}`, speaker: 'model', text: finalOutput }
                            ]);
                            setCurrentInput('');
                            setCurrentOutput('');
                        }

                        // Handle audio output
                        const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
                        if (base64Audio && outputAudioContextRef.current) {
                            const ctx = outputAudioContextRef.current;
                            nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
                            
                            const audioBuffer = await decodeAudioData(decode(base64Audio), ctx, 24000, 1);
                            const source = ctx.createBufferSource();
                            source.buffer = audioBuffer;
                            source.connect(ctx.destination);
                            
                            source.addEventListener('ended', () => {
                                audioSourcesRef.current.delete(source);
                            });

                            source.start(nextStartTimeRef.current);
                            nextStartTimeRef.current += audioBuffer.duration;
                            audioSourcesRef.current.add(source);
                        }

                        // Handle interruption
                        if (message.serverContent?.interrupted) {
                           for (const source of audioSourcesRef.current.values()) {
                                source.stop();
                                audioSourcesRef.current.delete(source);
                            }
                            nextStartTimeRef.current = 0;
                        }
                    },
                    onerror: (e: ErrorEvent) => {
                        setError(`Session error: ${e.message}`);
                        setIsSessionActive(false);
                        setIsLoading(false);
                    },
                    onclose: (e: CloseEvent) => {
                        setIsSessionActive(false);
                        setIsLoading(false);
                    },
                },
                config: {
                    responseModalities: [Modality.AUDIO],
                    inputAudioTranscription: {},
                    outputAudioTranscription: {},
                    speechConfig: {
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
                    },
                    systemInstruction: `You are a friendly and helpful AI assistant for the AI Content Generator application. Your name is Sparky. Keep your responses conversational and concise.`,
                },
            });
        } catch (e) {
            const message = e instanceof Error ? e.message : "An unknown error occurred.";
            setError(`Failed to start session: ${message}`);
            setIsLoading(false);
        }
    }, [currentInput, currentOutput]);

    const handleStopSession = useCallback(async () => {
        if (sessionPromiseRef.current) {
            const session = await sessionPromiseRef.current;
            session.close();
            sessionPromiseRef.current = null;
        }
        
        // Clean up audio resources
        mediaStreamRef.current?.getTracks().forEach(track => track.stop());
        scriptProcessorRef.current?.disconnect();
        mediaStreamSourceRef.current?.disconnect();
        inputAudioContextRef.current?.close();
        outputAudioContextRef.current?.close();

        setIsSessionActive(false);
    }, []);

    useEffect(() => {
        return () => {
            if (isSessionActive) {
                handleStopSession();
            }
        };
    }, [isSessionActive, handleStopSession]);

    const renderTranscriptItem = (item: TranscriptItem, isCurrent: boolean) => {
        const isUser = item.speaker === 'user';
        const Icon = isUser ? UserIcon : BotIcon;
        const bgColor = isUser ? 'bg-indigo-600/20' : 'bg-slate-700/40';
        const name = isUser ? (currentUser?.username || 'You') : 'Sparky';
        
        return (
            <div key={item.id} className={`flex items-start gap-4 p-4 rounded-lg ${bgColor}`}>
                <div className="flex-shrink-0 h-8 w-8 rounded-full bg-slate-800 flex items-center justify-center">
                    <Icon className="h-5 w-5 text-slate-400" />
                </div>
                <div>
                    <p className="font-bold text-slate-200">{name}</p>
                    <p className={`text-slate-300 ${isCurrent ? 'opacity-70' : ''}`}>{item.text}</p>
                </div>
            </div>
        );
    };

    return (
        <div className="h-full flex flex-col bg-slate-800/30 backdrop-blur-md rounded-2xl border border-slate-700/50 shadow-lg">
            {/* Header */}
            <header className="flex items-center justify-between p-4 border-b border-slate-700/50 flex-shrink-0">
                 <div className="flex items-center gap-3">
                    <MicIcon className="h-6 w-6 text-indigo-400" />
                    <h2 className="text-xl font-bold text-slate-100">Live Conversation</h2>
                </div>
                <div className="flex items-center gap-2">
                    <div className={`w-3 h-3 rounded-full transition-colors ${isSessionActive ? 'bg-green-400 animate-pulse' : 'bg-slate-500'}`}></div>
                    <span className="text-sm font-medium text-slate-300">
                        {isLoading ? 'Connecting...' : isSessionActive ? 'LIVE' : 'Offline'}
                    </span>
                </div>
            </header>

            {/* Transcript Area */}
            <div className="flex-grow overflow-y-auto p-4 md:p-6 custom-scrollbar">
                <div className="space-y-4">
                    {history.map(item => renderTranscriptItem(item, false))}
                    {currentInput && renderTranscriptItem({ id: 'current-user', speaker: 'user', text: currentInput }, true)}
                    {currentOutput && renderTranscriptItem({ id: 'current-model', speaker: 'model', text: currentOutput }, true)}
                    <div ref={transcriptEndRef} />
                </div>
            </div>
            
             {/* Footer & Controls */}
            <footer className="p-4 border-t border-slate-700/50 flex-shrink-0">
                {error && (
                    <div className="mb-4 p-3 rounded-lg flex items-start gap-3 text-sm bg-red-500/20 text-red-300 border border-red-500/30">
                        <p className="flex-grow">{error}</p>
                        <button onClick={() => setError(null)} className="text-slate-400 hover:text-white transition-colors flex-shrink-0">
                            <XCircleIcon className="h-5 w-5" />
                        </button>
                    </div>
                )}
                 {isSessionActive ? (
                    <button onClick={handleStopSession} className="w-full flex justify-center items-center gap-2 py-3 px-4 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-red-600 to-orange-500 hover:opacity-90">
                        <StopCircleIcon className="h-5 w-5" />
                        Stop Session
                    </button>
                ) : (
                    <button onClick={handleStartSession} disabled={isLoading} className="w-full flex justify-center items-center gap-2 py-3 px-4 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-90 disabled:opacity-50">
                        {isLoading ? <Spinner /> : <MicIcon className="h-5 w-5" />}
                        {isLoading ? 'Starting...' : 'Start Session'}
                    </button>
                )}
            </footer>
        </div>
    );
}

export default LiveView;
