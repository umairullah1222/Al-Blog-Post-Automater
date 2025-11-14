import type { User, PublicUser, SignupCredentials, LoginCredentials } from '../types.ts';

async function handleResponse(response: Response) {
    // This revised function handles both JSON and non-JSON responses more gracefully.
    // A server error could return HTML, which would cause a JSON parsing error.
    if (!response.ok) {
        let message;
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            try {
                const errorData = await response.json();
                message = errorData.message || `Request failed with status ${response.status}`;
            } catch (e) {
                message = `Request failed with status ${response.status}. Could not parse JSON error response.`;
            }
        } else {
            try {
                const errorText = await response.text();
                message = errorText || `Request failed with status ${response.status}`;
            } catch (e) {
                message = `Request failed with status ${response.status} and could not read response body.`
            }
        }
        throw new Error(message);
    }
    
    // For successful responses, we still expect JSON.
    try {
        const data = await response.json();
        return data;
    } catch (e) {
        console.error("Failed to parse successful auth response:", e);
        throw new Error("The server returned an invalid response for an authentication request.");
    }
}


export async function signup(newUser: SignupCredentials): Promise<{ success: boolean; message: string; verificationCode: string }> {
    const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'signup', data: newUser }),
    });
    return handleResponse(response);
}

export async function login(credentials: LoginCredentials): Promise<{ success: boolean; message: string; verificationCode: string }> {
    const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', data: credentials }),
    });
    return handleResponse(response);
}

export async function verify(email: string, code: string): Promise<{ success: boolean; user: PublicUser }> {
    const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', data: { email, code } }),
    });
    return handleResponse(response);
}

export async function logout(): Promise<{ success: boolean }> {
    const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
    });
    return handleResponse(response);
}

export async function getLoggedInUser(): Promise<PublicUser | null> {
    const response = await fetch('/api/auth?action=getSession', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
    });
    const data = await handleResponse(response);
    return data.user;
}

export async function updateProfilePicture(imageBase64: string): Promise<{ success: boolean, user: PublicUser }> {
    const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'updateProfilePicture', data: { imageBase64 } }),
    });
    return handleResponse(response);
}