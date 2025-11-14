
import type { WordPressCredentials } from '../types.ts';
import { markdownToHtml, parseGeneratedPost } from '../utils/markdown.ts';

export interface ExistingPost {
    title: string;
    link: string;
}

export interface WordPressCategory {
  id: number;
  name: string;
  count: number;
}

export interface WordPressTag {
    id: number;
    name: string;
}

// Helper to convert base64 to Blob for media upload
function base64ToBlob(base64: string, contentType: string = 'image/jpeg'): Blob {
    const byteCharacters = atob(base64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: contentType });
}

export async function testWordPressConnection(credentials: WordPressCredentials) {
    const { url, username, password } = credentials;
    if (!url || !username || !password) {
        throw new Error('URL, Username, and Application Password are required.');
    }
    const baseUrl = url.replace(/\/$/, '');
    const endpoint = `${baseUrl}/wp-json/wp/v2/users/me`;
    const basicAuth = 'Basic ' + btoa(`${username}:${password}`);
    
    const response = await fetch(endpoint, {
        method: 'GET',
        headers: { 'Authorization': basicAuth },
    });

    if (!response.ok) {
        let errorMessage = 'Connection failed. Please check URL, Username, and Application Password.';
        try {
            const errorData = await response.json();
            if (errorData.message) {
                errorMessage = errorData.message;
            }
        } catch(e) { /* Ignore parsing error */ }
        throw new Error(errorMessage);
    }

    return response.json();
}

export async function getExistingPosts(credentials: WordPressCredentials): Promise<ExistingPost[]> {
    const { url, username, password } = credentials;
    const baseUrl = url.replace(/\/$/, '');
    const endpoint = `${baseUrl}/wp-json/wp/v2/posts?per_page=20&_fields=title,link`;
    const basicAuth = 'Basic ' + btoa(`${username}:${password}`);

    const response = await fetch(endpoint, {
        method: 'GET',
        headers: { 'Authorization': basicAuth },
    });

    if (!response.ok) {
        throw new Error('Failed to fetch existing posts from WordPress.');
    }

    const data = await response.json();
    return data.map((post: any) => ({
        title: post.title.rendered,
        link: post.link,
    }));
}

export async function getWordPressCategories(credentials: WordPressCredentials): Promise<WordPressCategory[]> {
    const { url, username, password } = credentials;
    const baseUrl = url.replace(/\/$/, '');
    const endpoint = `${baseUrl}/wp-json/wp/v2/categories?per_page=100&_fields=id,name,count&hide_empty=true&orderby=count&order=desc`;
    const basicAuth = 'Basic ' + btoa(`${username}:${password}`);

    const response = await fetch(endpoint, {
        method: 'GET',
        headers: { 'Authorization': basicAuth },
    });

    if (!response.ok) {
        throw new Error('Failed to fetch categories from WordPress.');
    }

    return response.json();
}

export async function getOrCreateTags(credentials: WordPressCredentials, tagNames: string[]): Promise<number[]> {
    if (!tagNames || tagNames.length === 0) return [];
    
    const { url, username, password } = credentials;
    const baseUrl = url.replace(/\/$/, '');
    const basicAuth = 'Basic ' + btoa(`${username}:${password}`);

    // 1. Fetch existing tags to avoid creating duplicates
    const tagsEndpoint = `${baseUrl}/wp-json/wp/v2/tags?per_page=100&_fields=id,name`;
    const existingTagsResponse = await fetch(tagsEndpoint, { headers: { 'Authorization': basicAuth } });
    if (!existingTagsResponse.ok) throw new Error('Failed to fetch existing WordPress tags.');
    const existingTags: WordPressTag[] = await existingTagsResponse.json();
    const existingTagsMap = new Map(existingTags.map(tag => [tag.name.toLowerCase(), tag.id]));

    const tagIds: number[] = [];
    const tagsToCreate: string[] = [];

    // 2. Separate existing tags from new ones
    for (const name of tagNames) {
        const trimmedName = name.trim();
        if (trimmedName) {
            const lowerName = trimmedName.toLowerCase();
            if (existingTagsMap.has(lowerName)) {
                tagIds.push(existingTagsMap.get(lowerName)!);
            } else {
                tagsToCreate.push(trimmedName);
            }
        }
    }

    if (tagsToCreate.length === 0) return tagIds;

    // 3. Create new tags in parallel
    const createTagPromises = tagsToCreate.map(name => {
        const createEndpoint = `${baseUrl}/wp-json/wp/v2/tags`;
        return fetch(createEndpoint, {
            method: 'POST',
            headers: { 'Authorization': basicAuth, 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        }).then(res => {
            if (!res.ok) throw new Error(`Failed to create tag: ${name}`);
            return res.json();
        });
    });
    
    const newTags: WordPressTag[] = await Promise.all(createTagPromises);
    newTags.forEach(tag => tagIds.push(tag.id));
    
    return tagIds;
}


export async function publishPost(
    credentials: WordPressCredentials,
    markdownContent: string,
    imageBase64: string | null,
    scheduleDate?: Date,
    categoryId?: number | null,
    tagIds?: number[]
) {
    const { url, username, password } = credentials;
    if (!url || !username || !password) {
        throw new Error('WordPress URL, Username, and Application Password are required.');
    }

    const { title, content, altText } = parseGeneratedPost(markdownContent);
    const htmlContent = markdownToHtml(content);

    if (!title) {
        throw new Error("Could not parse a title (expected '## Title') from the generated content. Cannot publish.");
    }

    const baseUrl = url.replace(/\/$/, '');
    const basicAuth = 'Basic ' + btoa(`${username}:${password}`);

    let featuredMediaId: number | null = null;

    // Step 1: Upload the image to WordPress Media Library if it exists
    if (imageBase64) {
        try {
            const mediaEndpoint = `${baseUrl}/wp-json/wp/v2/media`;
            const imageBlob = base64ToBlob(imageBase64);
            const fileName = `${title.replace(/[\s\W]+/g, '-').toLowerCase() || 'generated-post-image'}.jpg`;

            const formData = new FormData();
            formData.append('file', imageBlob, fileName);
            formData.append('title', title);
            formData.append('alt_text', altText || `Header image for blog post titled: ${title}`);
            formData.append('caption', `Header image for blog post titled: ${title}`);
            
            const mediaResponse = await fetch(mediaEndpoint, {
                method: 'POST',
                headers: { 'Authorization': basicAuth },
                body: formData,
            });
            
            if (!mediaResponse.ok) {
                const errorData = await mediaResponse.json();
                throw new Error(errorData.message || 'Failed to upload image to WordPress.');
            }

            const mediaData = await mediaResponse.json();
            featuredMediaId = mediaData.id;

        } catch (e) {
            const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred during image upload.';
            // Re-throw the error to be caught by the calling function in App.tsx
            throw new Error(`Image upload failed: ${errorMessage}`);
        }
    }

    // Step 2: Create the post, with the featured image ID if available
    const postEndpoint = `${baseUrl}/wp-json/wp/v2/posts`;

    const body: {
        title: string;
        content: string;
        status: 'publish' | 'future';
        date?: string;
        featured_media?: number;
        categories?: number[];
        tags?: number[];
    } = {
        title,
        content: htmlContent,
        status: scheduleDate ? 'future' : 'publish',
    };

    if (scheduleDate) {
        body.date = scheduleDate.toISOString().slice(0, 19); // YYYY-MM-DDTHH:mm:ss
    }
    
    if (featuredMediaId) {
        body.featured_media = featuredMediaId;
    }

    if (categoryId) {
        body.categories = [categoryId];
    }

    if (tagIds && tagIds.length > 0) {
        body.tags = tagIds;
    }

    const response = await fetch(postEndpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': basicAuth,
        },
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        let errorMessage = 'Failed to publish. Check credentials and URL.';
        try {
             const errorData = await response.json();
             if (errorData.message) {
                errorMessage = errorData.message;
             }
        } catch (e) {
            // The response was not JSON, stick with the more generic error.
        }
        throw new Error(errorMessage);
    }

    return response.json();
}