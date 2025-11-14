import React, { useState, useEffect } from 'react';
import { useAppContext } from '../contexts/AppContext.tsx';
import { AutomationIcon, CheckCircleIcon, XCircleIcon, PenIcon } from './icons.tsx';
import Spinner from './Spinner.tsx';
import { Tone, Length } from '../types.ts';
import type { AutomationSettings, AutomationJob } from '../types.ts';
import AuthPrompt from './AuthPrompt.tsx';

// Re-usable components from other files.
const Label: React.FC<{ htmlFor: string; children: React.ReactNode }> = ({ htmlFor, children }) => (
    <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-300 mb-2">
        {children}
    </label>
);

const inputBaseStyles = "w-full bg-slate-900/70 border border-slate-700 rounded-lg shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm transition-colors placeholder:text-slate-400 disabled:opacity-50";

const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = (props) => (
    <select {...props} className={`${inputBaseStyles} ${props.className || ''}`} />
);

const TextArea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = (props) => (
     <textarea {...props} className={`${inputBaseStyles} ${props.className || ''}`} />
);

const Checkbox: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({ className, ...props }) => (
    <input type="checkbox" className={`h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50 ${className}`} {...props} />
);
const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = (props) => (
    <input {...props} className={`${inputBaseStyles} ${props.className || ''}`} />
);


function AutomationView(): React.ReactNode {
    const {
        automationQueue,
        isAutomating,
        handleStartAutomation,
        handleStopAutomation,
        userPreferences,
        wordPressCredentials,
        wordPressCategories,
        areCategoriesLoading,
        fetchWordPressCategories,
    } = useAppContext();

    const [topics, setTopics] = useState('');
    const [settings, setSettings] = useState<AutomationSettings>({
        tone: userPreferences?.defaultTone || Tone.INFORMATIVE,
        length: userPreferences?.defaultLength || Length.MEDIUM,
        autoPublish: false,
        schedulePosts: false, // Not implemented in handler yet, but UI can have it.
        publishTimes: "09:00",
        categoryId: null,
        tags: '',
    });
    
    useEffect(() => {
        if (wordPressCredentials.url && settings.autoPublish) {
            fetchWordPressCategories();
        }
    }, [wordPressCredentials.url, settings.autoPublish, fetchWordPressCategories]);

    const canStart = wordPressCredentials.url && wordPressCredentials.username && wordPressCredentials.password;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const topicList = topics.split('\n').map(t => t.trim()).filter(Boolean);
        if (topicList.length > 0) {
            handleStartAutomation(topicList, settings);
        }
    };

    const handleSettingsChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        
        if (type === 'checkbox') {
            const { checked } = e.target as HTMLInputElement;
            setSettings(prev => ({ ...prev, [name]: checked }));
        } else if (name === 'categoryId') {
            setSettings(prev => ({...prev, categoryId: value ? parseInt(value, 10) : null}));
        }
        else {
            setSettings(prev => ({ ...prev, [name]: value as any }));
        }
    };
    
    const getStatusIcon = (status: AutomationJob['status']) => {
        switch (status) {
            case 'pending':
                return <div className="h-3 w-3 rounded-full bg-slate-500" title="Pending"></div>;
            case 'generating':
            case 'publishing':
                return <Spinner className="h-4 w-4 text-blue-400" />;
            case 'completed':
                return <CheckCircleIcon className="h-5 w-5 text-green-400" />;
            case 'error':
                return <XCircleIcon className="h-5 w-5 text-red-400" />;
            default:
                return null;
        }
    };

    return (
        <div className="grid grid-cols-12 gap-6 h-full">
            {/* Left Column: Settings */}
            <div className="col-span-12 lg:col-span-5 h-full">
                <div className="bg-slate-800/30 backdrop-blur-md p-6 rounded-2xl border border-slate-700/50 h-full flex flex-col gap-y-6 shadow-lg overflow-y-auto custom-scrollbar">
                    <div className="flex items-center gap-3">
                        <AutomationIcon className="h-6 w-6 text-indigo-400" />
                        <h2 className="text-xl font-bold text-slate-100">Automation Setup</h2>
                    </div>
                    
                    <form onSubmit={handleSubmit} className="space-y-6 flex-grow flex flex-col">
                        <div className="flex-grow space-y-4">
                            <div>
                                <Label htmlFor="topics">Topics (one per line)</Label>
                                <TextArea id="topics" value={topics} onChange={e => setTopics(e.target.value)} rows={5} placeholder="e.g., The future of React&#10;Getting started with serverless functions" disabled={isAutomating} />
                            </div>
                            
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <Label htmlFor="tone">Tone of Voice</Label>
                                    <Select id="tone" name="tone" value={settings.tone} onChange={handleSettingsChange} disabled={isAutomating}>
                                        {Object.values(Tone).map(t => <option key={t} value={t} className="bg-slate-800">{t}</option>)}
                                    </Select>
                                </div>
                                <div>
                                    <Label htmlFor="length">Article Length</Label>
                                    <Select id="length" name="length" value={settings.length} onChange={handleSettingsChange} disabled={isAutomating}>
                                        {Object.values(Length).map(l => <option key={l} value={l} className="bg-slate-800">{l}</option>)}
                                    </Select>
                                </div>
                            </div>

                             <div className="p-4 rounded-lg bg-slate-900/40 border border-slate-700 space-y-4">
                                <label htmlFor="autoPublish" className="flex items-center gap-3 cursor-pointer">
                                    <Checkbox id="autoPublish" name="autoPublish" checked={settings.autoPublish} onChange={handleSettingsChange} disabled={isAutomating || !canStart} />
                                    <span className="font-medium text-slate-200">Auto-publish to WordPress</span>
                                </label>
                                {!canStart && <p className="text-xs text-amber-400 pl-7">WordPress credentials must be set in Settings to enable auto-publishing.</p>}
                                
                                {settings.autoPublish && canStart && (
                                     <div className="pl-7 space-y-4 animate-fade-in">
                                        <div>
                                            <Label htmlFor="categoryId">Category</Label>
                                            <Select id="categoryId" name="categoryId" value={settings.categoryId ?? ''} onChange={handleSettingsChange} disabled={isAutomating || areCategoriesLoading}>
                                                <option value="">-- Select Category --</option>
                                                {wordPressCategories.map(cat => <option key={cat.id} value={cat.id}>{cat.name} ({cat.count})</option>)}
                                            </Select>
                                        </div>
                                         <div>
                                            <Label htmlFor="tags">Tags (comma-separated)</Label>
                                            <Input id="tags" name="tags" value={settings.tags} onChange={handleSettingsChange} disabled={isAutomating} placeholder="e.g., tech, ai, development" />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="space-y-3">
                            {isAutomating ? (
                                <button type="button" onClick={handleStopAutomation} className="w-full flex justify-center items-center py-3 px-4 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-red-600 to-orange-600 hover:opacity-90">
                                    Stop Automation
                                </button>
                            ) : (
                                <button type="submit" disabled={!topics.trim() || (settings.autoPublish && !canStart)} className="w-full flex justify-center items-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-900 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed">
                                    Start Automation
                                </button>
                            )}
                        </div>
                    </form>
                </div>
            </div>
            
            {/* Right Column: Queue */}
            <div className="col-span-12 lg:col-span-7 h-full">
                 <div className="bg-slate-800/30 backdrop-blur-md p-6 rounded-2xl border border-slate-700/50 h-full flex flex-col shadow-lg">
                     <div className="flex items-center gap-3 mb-4">
                        <PenIcon className="h-6 w-6 text-indigo-400" />
                        <h2 className="text-xl font-bold text-slate-100">Automation Queue</h2>
                    </div>
                    
                    {automationQueue.length === 0 ? (
                        <div className="flex-grow flex items-center justify-center text-center text-slate-400">
                             <p>Your automation jobs will appear here.</p>
                        </div>
                    ) : (
                        <div className="flex-grow overflow-y-auto custom-scrollbar -mr-2 pr-2">
                             <ul className="space-y-3">
                                {automationQueue.map(job => (
                                    <li key={job.id} className="bg-slate-900/50 p-3 rounded-lg flex items-center gap-4 border border-slate-700/70">
                                        <div className="flex-shrink-0 w-5 h-5 flex items-center justify-center">{getStatusIcon(job.status)}</div>
                                        <div className="flex-grow">
                                            <p className="font-medium text-slate-200">{job.topic}</p>
                                            {job.resultMessage && (
                                                <p className="text-xs text-slate-400 mt-1" dangerouslySetInnerHTML={{ __html: job.resultMessage }}></p>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default AutomationView;
