import type { GenerateOptions, ResearchResult, GroundingSource, SeoAnalysisResult, RepurposeFormat } from '../types.ts';
import type { ExistingPost } from './wordpressService.ts';

/**
 * Handles API responses from the serverless function proxy.
 * Throws an error for non-successful responses.
 * @param response The raw Response object from fetch.
 */
async function handleApiResponse(response: Response) {
    if (!response.ok) {
        let errorMessage = 'An unknown API error occurred.';
        try {
            const errorData = await response.json();
            if (errorData.error) {
                errorMessage = errorData.error;
            } else {
                errorMessage = `API request failed with status ${response.status}`;
            }
        } catch (e) {
            // Could not parse JSON, use status text or a generic message
            errorMessage = response.statusText || `API request failed with status ${response.status}`;
        }
        throw new Error(errorMessage);
    }
    return response;
}

/**
 * Generates a blog post as a stream of text.
 * @param options The generation options.
 * @param existingPosts Optional list of existing posts for internal linking.
 * @returns A ReadableStream that yields string chunks of the generated post.
 */
export async function generateBlogPostStream(
    options: GenerateOptions,
    existingPosts?: ExistingPost[]
): Promise<ReadableStream<Uint8Array>> {
    const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generateStream', options, existingPosts }),
    });

    await handleApiResponse(response);

    if (!response.body) {
        throw new Error('The response body is empty.');
    }

    return response.body;
}

/**
 * Generates a blog post using Google Search for grounding.
 * @param options The generation options.
 * @returns An object containing the generated content and grounding sources.
 */
export async function generateBlogPostGrounded(
    options: GenerateOptions
): Promise<{ content: string; groundingSources: GroundingSource[] }> {
    const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generateGrounded', options }),
    });

    await handleApiResponse(response);
    return response.json();
}

/**
 * Generates a header image for a given topic.
 * @param topic The topic of the blog post.
 * @returns A base64 encoded string of the generated image.
 */
export async function generatePostImage(topic: string): Promise<string> {
    const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generateImage', topic }),
    });

    await handleApiResponse(response);
    const data = await response.json();
    return data.image;
}

/**
 * Analyzes a topic or URL for content ideas and SEO keywords.
 * @param query The topic or URL to analyze.
 * @returns A ResearchResult object.
 */
export async function analyzeContent(query: string): Promise<ResearchResult> {
     const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyzeContent', query }),
    });

    await handleApiResponse(response);
    return response.json();
}

/**
 * Performs an SEO analysis on markdown content.
 * @param markdownContent The blog post content in markdown format.
 * @returns An SeoAnalysisResult object.
 */
export async function analyzeSeo(markdownContent: string): Promise<SeoAnalysisResult> {
    const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyzeSeo', markdownContent }),
    });

    await handleApiResponse(response);
    return response.json();
}

/**
 * Repurposes markdown content into a different format (e.g., Twitter thread).
 * @param markdownContent The original blog post content.
 * @param format The target format for repurposing.
 * @returns An object containing the repurposed content string.
 */
export async function repurposeContent(markdownContent: string, format: RepurposeFormat): Promise<{ content: string }> {
     const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'repurposeContent', markdownContent, format }),
    });

    await handleApiResponse(response);
    return response.json();
}


/**
 * Initiates a video generation job on the backend.
 * @param imageBase64 The base64 encoded source image.
 * @param prompt The user's text prompt.
 * @param aspectRatio The desired aspect ratio.
 * @returns The initial operation object from the API.
 */
export async function generateVideoFromImage(
    imageBase64: string,
    prompt: string,
    aspectRatio: '16:9' | '9:16'
): Promise<any> { // Returns the operation object
    const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            action: 'generateVideo',
            payload: { imageBase64, prompt, aspectRatio },
        }),
    });

    await handleApiResponse(response);
    return response.json();
}

/**
 * Polls the backend for the status of a video generation operation.
 * @param operation The operation object to check.
 * @returns The updated operation object.
 */
export async function getVideoOperationStatus(operation: any): Promise<any> {
    const response = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getVideoOperationStatus', payload: { operation } }),
    });

    await handleApiResponse(response);
    return response.json();
}