import React, { useState, useEffect, useRef } from 'react';
import { useAppContext } from '../contexts/AppContext.tsx';
import { VideoIcon, UploadCloudIcon, XCircleIcon } from './icons.tsx';
import Spinner from './Spinner.tsx';
import AuthPrompt from './AuthPrompt.tsx';

const loadingMessages = [
    "Warming up the digital director's chair...",
    "Rendering the first few frames...",
    "Consulting with the AI cinematographer...",
    "This can take a few minutes. Great art needs patience!",
    "Adding a touch of cinematic magic...",
    "Finalizing the video render...",
    "The digital popcorn is popping, almost ready!"
];

// Helper to convert file to base64
const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = error => reject(error);
    });
};

function VideoView(): React.ReactNode {
    const { 
        videoGenerationState,
        generatedVideo,
        videoGenerationError,
        videoGenerationProgressMessage,
        handleGenerateVideo,
        clearVideoGeneration,
    } = useAppContext();

    const [imageSrc, setImageSrc] = useState<string | null>(null);
    const [prompt, setPrompt] = useState('');
    const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
    const [apiKeySelected, setApiKeySelected] = useState(true);
    const [currentLoadingMessage, setCurrentLoadingMessage] = useState(loadingMessages[0]);

    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const checkApiKey = async () => {
            if (window.aistudio && !(await window.aistudio.hasSelectedApiKey())) {
                setApiKeySelected(false);
            }
        };
        checkApiKey();
        return () => clearVideoGeneration();
    }, [clearVideoGeneration]);

    useEffect(() => {
        if (videoGenerationState === 'generating') {
            const intervalId = setInterval(() => {
                setCurrentLoadingMessage(prev => {
                    const currentIndex = loadingMessages.indexOf(prev);
                    return loadingMessages[(currentIndex + 1) % loadingMessages.length];
                });
            }, 4000);
            return () => clearInterval(intervalId);
        }
    }, [videoGenerationState]);

    useEffect(() => {
        // This handles resetting the API key selection prompt if a key-related error occurs
        if (videoGenerationError?.includes("invalid or lack the necessary permissions")) {
            setApiKeySelected(false);
        }
    }, [videoGenerationError]);

    const handleSelectKey = async () => {
        if(window.aistudio) {
           await window.aistudio.openSelectKey();
           setApiKeySelected(true); // Assume success to allow user to proceed
           clearVideoGeneration(); // Clear any previous error
        }
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const base64 = await fileToBase64(file);
            setImageSrc(base64);
        }
    };
    
    const handleGenerate = () => {
        if (imageSrc) {
            handleGenerateVideo(imageSrc, prompt, aspectRatio);
        }
    };

    const handleReset = () => {
        setImageSrc(null);
        setPrompt('');
        clearVideoGeneration();
    };

    if (!apiKeySelected) {
        return (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-slate-800/30 backdrop-blur-md rounded-2xl border border-slate-700/50 shadow-lg">
                <VideoIcon className="h-12 w-12 text-slate-500 mb-4" />
                <h3 className="text-xl font-semibold text-slate-200">API Key Required for Veo</h3>
                <p className="mt-2 max-w-md text-slate-400">Video generation with Veo is a powerful feature that requires you to select your own API key. This helps manage usage and associated costs.</p>
                <p className="text-xs text-slate-500 mt-2">For information about billing, see the <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noopener noreferrer" className="underline hover:text-cyan-400">documentation</a>.</p>
                <button onClick={handleSelectKey} className="mt-6 px-6 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-semibold rounded-lg shadow-lg hover:opacity-90 transition-transform transform hover:scale-105">Select API Key</button>
            </div>
        );
    }
    
    const isGenerating = videoGenerationState === 'generating';

    if (isGenerating || videoGenerationState === 'success' || videoGenerationState === 'error') {
        return (
             <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-slate-800/30 backdrop-blur-md rounded-2xl border border-slate-700/50 shadow-lg">
                {isGenerating && (
                    <>
                        <Spinner className="h-12 w-12 text-white" />
                        <h3 className="text-xl font-semibold text-slate-200 mt-6">{currentLoadingMessage}</h3>
                        <p className="text-sm text-slate-400 mt-2">{videoGenerationProgressMessage}</p>
                    </>
                )}
                {videoGenerationState === 'error' && (
                    <div className="text-red-300 bg-red-500/10 p-6 rounded-lg">
                        <XCircleIcon className="h-12 w-12 mx-auto mb-4" />
                        <h3 className="text-xl font-semibold text-red-200">Generation Failed</h3>
                        <p className="mt-2 max-w-md">{videoGenerationError}</p>
                        <button onClick={handleReset} className="mt-6 py-2 px-5 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition-colors">Try Again</button>
                    </div>
                )}
                 {videoGenerationState === 'success' && generatedVideo && (
                    <div className="w-full max-w-2xl animate-fade-in">
                        <h3 className="text-2xl font-bold text-slate-100 mb-4">Video Generated Successfully!</h3>
                        <video src={generatedVideo.url} controls autoPlay muted loop className="w-full rounded-lg shadow-lg border border-slate-700" />
                        <div className="mt-6 flex gap-4 justify-center">
                            <button onClick={handleReset} className="py-2 px-5 rounded-lg text-sm font-medium text-slate-300 bg-slate-700 hover:bg-slate-600 transition-colors">Create Another</button>
                            <a href={generatedVideo.url} download={`generated-video-${Date.now()}.mp4`} className="py-2 px-5 rounded-lg text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors inline-block">Download Video</a>
                        </div>
                    </div>
                )}
            </div>
        );
    }


    return (
        <div className="grid grid-cols-12 gap-6 h-full">
            {/* Left side: Upload and Preview */}
            <div className="col-span-12 lg:col-span-7 h-full">
                 <div className="bg-slate-800/30 backdrop-blur-md p-6 rounded-2xl border border-slate-700/50 h-full flex flex-col shadow-lg items-center justify-center">
                    <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
                    {imageSrc ? (
                        <div className="relative w-full h-full animate-fade-in">
                            <img src={imageSrc} alt="Upload preview" className="w-full h-full object-contain rounded-lg" />
                            <button onClick={() => setImageSrc(null)} className="absolute top-2 right-2 p-1 bg-black/50 rounded-full text-white hover:bg-black/80 transition-colors">
                                <XCircleIcon className="h-6 w-6" />
                            </button>
                        </div>
                    ) : (
                        <div className="text-center">
                            <UploadCloudIcon className="h-16 w-16 text-slate-500 mx-auto mb-4" />
                            <h3 className="text-xl font-semibold text-slate-200">Upload an Image</h3>
                            <p className="mt-2 text-slate-400">Drag & drop or click to select a file.</p>
                            <button onClick={() => fileInputRef.current?.click()} className="mt-4 px-5 py-2 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700 transition-colors">
                                Select Image
                            </button>
                        </div>
                    )}
                </div>
            </div>
            
            {/* Right side: Controls */}
             <div className="col-span-12 lg:col-span-5 h-full">
                 <div className="bg-slate-800/30 backdrop-blur-md p-6 rounded-2xl border border-slate-700/50 h-full flex flex-col gap-y-6 shadow-lg overflow-y-auto">
                    <div className="flex items-center gap-3">
                        <VideoIcon className="h-6 w-6 text-indigo-400" />
                        <h2 className="text-xl font-bold text-slate-100">Video Generation</h2>
                    </div>
                    <div className="space-y-6 flex-grow flex flex-col">
                        <div>
                             <label htmlFor="prompt" className="block text-sm font-medium text-slate-300 mb-2">Prompt (Optional)</label>
                             <textarea id="prompt" value={prompt} onChange={e => setPrompt(e.target.value)} rows={4} placeholder="e.g., A cinematic shot, the camera slowly zooms out." className="w-full bg-slate-900/70 border border-slate-700 rounded-lg shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-slate-400" />
                        </div>
                        <div>
                             <label className="block text-sm font-medium text-slate-300 mb-2">Aspect Ratio</label>
                             <div className="flex bg-slate-900/50 p-1 rounded-lg">
                                <button onClick={() => setAspectRatio('16:9')} className={`w-1/2 py-2 text-sm font-semibold rounded-md transition-colors ${aspectRatio === '16:9' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>16:9 (Landscape)</button>
                                <button onClick={() => setAspectRatio('9:16')} className={`w-1/2 py-2 text-sm font-semibold rounded-md transition-colors ${aspectRatio === '9:16' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>9:16 (Portrait)</button>
                            </div>
                        </div>
                         <div className="mt-auto pt-4">
                            <button onClick={handleGenerate} disabled={!imageSrc || isGenerating} className="w-full flex justify-center items-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all">
                                Generate Video
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default VideoView;
