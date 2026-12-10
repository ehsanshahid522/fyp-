import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../config/api.config';
import { assertSecureWebApi } from '../utils/secureApi';

const AuthContext = createContext({});
const isBackendSessionToken = (value) => (
  typeof value === 'string' && value.trim().split('.').length === 3
);

export const AuthProvider = ({ children }) => {
  const [userRole, setUserRole] = useState(null);
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingSignup, setPendingSignup] = useState(null);
  const pendingSignupRef = useRef(null);
  const pendingBackendSessionRef = useRef(null);

  // Initialize status - load persisted session if exists
  useEffect(() => {
    const loadSession = async () => {
      try {
        const persistedToken = await AsyncStorage.getItem('roadrescue_token');
        const persistedUser = await AsyncStorage.getItem('roadrescue_user');
        
        if (persistedToken && persistedUser) {
          if (!isBackendSessionToken(persistedToken)) {
            await AsyncStorage.removeItem('roadrescue_token');
            await AsyncStorage.removeItem('roadrescue_user');
            return;
          }

          const parsedUser = JSON.parse(persistedUser);
          setToken(persistedToken);
          setUser(parsedUser);
          setUserRole(parsedUser.role);
          
          // Background sync profile status
          try {
            const response = await fetch(`${API_URL}/auth/me`, {
              method: 'GET',
              headers: {
                'Authorization': `Bearer ${persistedToken}`
              }
            });
            if (response.ok) {
              const profileData = await response.json();
              setUser(profileData.user);
              setUserRole(profileData.user.role);
              await AsyncStorage.setItem('roadrescue_user', JSON.stringify(profileData.user));
            } else {
              // Token might be expired/revoked, clear session
              setUserRole(null);
              setUser(null);
              setToken(null);
              await AsyncStorage.removeItem('roadrescue_token');
              await AsyncStorage.removeItem('roadrescue_user');
            }
          } catch (profileError) {
            console.log('Background profile sync failed:', profileError);
          }
        }
      } catch (e) {
        console.log('Failed to load session:', e);
      } finally {
        setIsLoading(false);
      }
    };

    loadSession();
  }, []);

  const beginSignup = (details) => {
    pendingSignupRef.current = details;
    pendingBackendSessionRef.current = null;
    setPendingSignup(details);
  };

  const clearPendingSignup = () => {
    pendingSignupRef.current = null;
    pendingBackendSessionRef.current = null;
    setPendingSignup(null);
  };

  const persistSession = async (session) => {
    setToken(session.token);
    setUserRole(session.user.role);
    setUser(session.user);
    await AsyncStorage.setItem('roadrescue_token', session.token);
    await AsyncStorage.setItem('roadrescue_user', JSON.stringify(session.user));
  };

  const updateSessionUser = async (nextUserOrPatch) => {
    if (!nextUserOrPatch) return null;
    const baseUser = user || pendingBackendSessionRef.current?.user || {};
    const mergedUser = nextUserOrPatch.id ? nextUserOrPatch : { ...baseUser, ...nextUserOrPatch };

    if (pendingBackendSessionRef.current) {
      pendingBackendSessionRef.current = {
        token: pendingBackendSessionRef.current.token,
        user: mergedUser,
      };
    }

    if (token && mergedUser?.id) {
      setUser(mergedUser);
      await AsyncStorage.setItem('roadrescue_user', JSON.stringify(mergedUser));
    }

    return mergedUser;
  };

  const completePendingSession = async () => {
    const pendingSession = pendingBackendSessionRef.current;
    if (!pendingSession?.token || !pendingSession?.user?.id || !pendingSession?.user?.role) {
      return false;
    }
    await persistSession({ token: pendingSession.token, user: pendingSession.user });
    clearPendingSignup();
    return true;
  };

  const completePhoneSignup = async (idToken) => {
    const signup = pendingSignupRef.current;
    if (!signup) throw new Error('Signup details expired. Return to signup and try again.');

    assertSecureWebApi();

    const response = await fetch(`${API_URL}/auth/firebase-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken,
        fullName: signup.fullName,
        email: signup.email,
        phone: signup.phone,
        password: signup.password,
        role: signup.role,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || `Verified signup failed (${response.status}).`);
    if (!data.token || !data.user?.id || !data.user?.role) {
      throw new Error('The server did not return a valid authenticated session.');
    }

    if (data.user.role === 'DRIVER') {
      await persistSession({ token: data.token, user: data.user });
      clearPendingSignup();
    } else {
      pendingBackendSessionRef.current = { token: data.token, user: data.user };
    }
    return data;
  };

  // Login User
  const login = async (email, password) => {
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Login failed');
      }
      if (
        !isBackendSessionToken(data.token) ||
        !data.user?.id ||
        !data.user?.role
      ) {
        throw new Error('The server did not return a valid authenticated session.');
      }

      setToken(data.token.trim());
      setUserRole(data.user.role);
      setUser(data.user);
      clearPendingSignup();

      // Persist to storage
      await AsyncStorage.setItem('roadrescue_token', data.token.trim());
      await AsyncStorage.setItem('roadrescue_user', JSON.stringify(data.user));
      return data;
    } catch (error) {
      throw error;
    }
  };

  const updateUserProfile = async (profile) => {
    if (!token) throw new Error('You must be signed in to update your profile.');

    const response = await fetch(`${API_URL}/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(profile),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || `Profile update failed (${response.status})`);
    }
    if (!data.user?.id || !data.user?.role) {
      throw new Error('The server returned an invalid profile response.');
    }

    setUser(data.user);
    await AsyncStorage.setItem('roadrescue_user', JSON.stringify(data.user));
    return data.user;
  };

  // Upload documents (Protected)
  const uploadDocs = async (cnicFront, cnicBack, workshopPics, policeCert) => {
    try {
      const uploadToken = token || pendingBackendSessionRef.current?.token;
      if (!uploadToken) throw new Error('Complete phone verification before uploading documents.');

      const formData = new FormData();
      const appendDocument = async (field, asset) => {
        if (!asset?.uri || !asset?.name) {
          throw new Error('A selected document is missing its file name or local URI.');
        }

        const extension = asset.name.split('.').pop()?.toLowerCase();
        const inferredTypes = {
          jpg: 'image/jpeg',
          jpeg: 'image/jpeg',
          png: 'image/png',
          webp: 'image/webp',
          pdf: 'application/pdf',
        };
        const type = asset.mimeType || asset.file?.type || inferredTypes[extension] || 'application/octet-stream';
        if (Platform.OS === 'web') {
          const file = asset.file || await fetch(asset.uri).then((response) => {
            if (!response.ok) throw new Error(`Could not read ${asset.name}.`);
            return response.blob();
          });
          formData.append(field, file, asset.name);
          return;
        }

        formData.append(field, { uri: asset.uri, name: asset.name, type });
      };

      await appendDocument('cnicFront', cnicFront);
      await appendDocument('cnicBack', cnicBack);
      for (const workshopPhoto of workshopPics) {
        await appendDocument('workshopPics', workshopPhoto);
      }
      await appendDocument('policeCert', policeCert);
      if (Platform.OS === 'web') assertSecureWebApi();

      const response = await fetch(`${API_URL}/auth/upload-docs`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${uploadToken}`
        },
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Documents upload failed');
      }

      const resolvedUser = data.user || {
        ...(pendingBackendSessionRef.current?.user || user || {}),
        documents: data.documents,
        verificationStatus: 'PENDING',
      };

      // Keep signup session pending until FaceVerificationScreen completes
      const pendingSession = pendingBackendSessionRef.current;
      if (pendingSession) {
        pendingBackendSessionRef.current = {
          token: pendingSession.token,
          user: resolvedUser,
        };
      } else if (resolvedUser?.id) {
        setUser(resolvedUser);
        await AsyncStorage.setItem('roadrescue_user', JSON.stringify(resolvedUser));
      }
      return data;
    } catch (error) {
      console.error(error);
      throw error;
    }
  };

  // Logout
  const logout = async () => {
    setUserRole(null);
    setUser(null);
    setToken(null);
    clearPendingSignup();
    try {
      await AsyncStorage.removeItem('roadrescue_token');
      await AsyncStorage.removeItem('roadrescue_user');
    } catch (e) {
      console.error('Failed to clear session during logout:', e);
    }
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      userRole, 
      token, 
      isLoading, 
      pendingSignup,
      pendingBackendSessionRef,
      beginSignup,
      clearPendingSignup,
      completePhoneSignup,
      completePendingSession,
      updateSessionUser,
      login, 
      updateUserProfile,
      uploadDocs, 
      logout 
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);