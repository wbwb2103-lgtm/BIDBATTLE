import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { Login } from '../pages/Login';
import { Register } from '../pages/Register';

const mockSignIn = vi.fn();
const mockSignInWithGoogle = vi.fn();
const mockSignUp = vi.fn();
const mockReset = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  GOOGLE_OAUTH_REDIRECT_KEY: 'bidbattle_google_oauth_redirect',
  useAuth: () => ({
    signIn: mockSignIn,
    signInWithGoogle: mockSignInWithGoogle,
    signUp: mockSignUp,
    sendPasswordReset: mockReset,
  }),
}));

describe('Auth Forms Validation', () => {
  it('validates login email and empty password before invoking signIn', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <Login />
        </ToastProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Please enter your password.')).toBeInTheDocument();
    expect(mockSignIn).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/email address/i), 'buyer@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'StrongPass#1');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(mockSignIn).toHaveBeenCalledWith('buyer@example.com', 'StrongPass#1', true);
  });

  it('starts Google sign-in and preserves the requested destination', async () => {
    const user = userEvent.setup();
    mockSignInWithGoogle.mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: '/sell' } }]}>
        <ToastProvider>
          <Login />
        </ToastProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /continue with google/i }));

    expect(mockSignInWithGoogle).toHaveBeenCalledWith(true);
    expect(window.sessionStorage.getItem('bidbattle_google_oauth_redirect')).toBe('/sell');
  });

  it('validates registration password match and strength', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <Register />
        </ToastProvider>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/full name/i), 'Maya Lin');
    await user.type(screen.getByLabelText(/email address/i), 'maya@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'weak');
    await user.type(screen.getByLabelText(/confirm password/i), 'different');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(screen.getByText(/Password does not meet all strength requirements/i)).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    expect(mockSignUp).not.toHaveBeenCalled();
  });
});
