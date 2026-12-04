import React, { useState, useEffect } from 'react';
import Layout from './components/layout/Layout';
import AuthPage from './pages/AuthPage';
import HomeHub from './pages/HomeHub';
import StartMeeting from './pages/StartMeeting';
import JoinMeeting from './pages/JoinMeeting';
import MeetingRoom from './pages/MeetingRoom';
import MeetingHistory from './pages/MeetingHistory';
import Dashboard from './pages/Dashboard';
import CompanySetup from './pages/CompanySetup';
import MeetingCreation from './pages/MeetingCreation';
import MeetingResults from './pages/MeetingResults';
import { joinMeetingSession } from './services/api';

const INITIAL_COMPANY = {
  name: 'Acme Technologies',
};

const INITIAL_EMPLOYEES = [
  { name: 'Akhil Sharma', email: 'akhil35177@gmail.com', role: 'Lead Backend Engineer' },
  { name: 'Priya Reddy', email: 'priya@acme.com', role: 'Frontend Developer' },
  { name: 'Vikram Singh', email: 'vikram@acme.com', role: 'DevOps & Security Engineer' },
  { name: 'Rahul Sharma', email: 'rahul@acme.com', role: 'Backend Developer' },
  { name: 'Arjun Kumar', email: 'arjun@acme.com', role: 'Project Manager' },
  { name: 'Omar Khan', email: 'omar@acme.com', role: 'QA Engineer' },
  { name: 'Elena Rodriguez', email: 'elena@acme.com', role: 'Engineering Manager' },
];

export default function App() {
  // Authenticated User State
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('meetmind_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Navigation State: 'home' (first page after auth) | 'start-meeting' | 'join-meeting' | 'meeting-room' | 'history' | 'dashboard' | 'company' | 'new-meeting' | 'results'
  const [currentView, setCurrentView] = useState('home');

  // Company State with LocalStorage Persistence
  const [company, setCompany] = useState(() => {
    try {
      const saved = localStorage.getItem('meetmind_company');
      return saved ? JSON.parse(saved) : INITIAL_COMPANY;
    } catch {
      return INITIAL_COMPANY;
    }
  });

  // Employee State with LocalStorage Persistence
  const [employees, setEmployees] = useState(() => {
    try {
      const saved = localStorage.getItem('meetmind_employees');
      return saved ? JSON.parse(saved) : INITIAL_EMPLOYEES;
    } catch {
      return INITIAL_EMPLOYEES;
    }
  });

  // Processed Meetings History & Active Result
  const [processedMeetings, setProcessedMeetings] = useState(() => {
    try {
      const saved = localStorage.getItem('meetmind_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activeMeetingResult, setActiveMeetingResult] = useState(() => {
    try {
      const saved = localStorage.getItem('meetmind_active_result');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Active Live Meeting Room & Selected History Session
  const [activeRoom, setActiveRoom] = useState(null);
  const [selectedHistorySession, setSelectedHistorySession] = useState(null);

  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem('meetmind_user', JSON.stringify(currentUser));
      } else {
        localStorage.removeItem('meetmind_user');
      }
    } catch (e) {
      console.warn('Failed to persist user to localStorage', e);
    }
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem('meetmind_company', JSON.stringify(company));
    } catch (e) {
      console.warn('Failed to persist company to localStorage', e);
    }
  }, [company]);

  useEffect(() => {
    try {
      localStorage.setItem('meetmind_employees', JSON.stringify(employees));
    } catch (e) {
      console.warn('Failed to persist employees to localStorage', e);
    }
  }, [employees]);

  useEffect(() => {
    try {
      localStorage.setItem('meetmind_history', JSON.stringify(processedMeetings));
    } catch (e) {
      console.warn('Failed to persist meeting history to localStorage', e);
    }
  }, [processedMeetings]);

  useEffect(() => {
    if (activeMeetingResult) {
      try {
        localStorage.setItem('meetmind_active_result', JSON.stringify(activeMeetingResult));
      } catch (e) {
        console.warn('Failed to persist active result to localStorage', e);
      }
    }
  }, [activeMeetingResult]);

  const handleAuthenticated = ({ user, companyName }) => {
    setCurrentUser(user);
    if (companyName) {
      setCompany((prev) => ({ ...prev, name: companyName }));
    }
    setEmployees((prev) => {
      const exists = prev.some(
        (e) => e.email.toLowerCase() === user.email.toLowerCase(),
      );
      return exists ? prev : [...prev, user];
    });
    setCurrentView('home');
  };

  const handleSignOut = () => {
    setCurrentUser(null);
    setActiveRoom(null);
    setCurrentView('home');
  };

  const handleMeetingProcessed = (result) => {
    setActiveMeetingResult(result);
    setProcessedMeetings((prev) => [result, ...prev]);
  };

  const handleOpenRoomByCode = async (roomCode) => {
    if (!currentUser) return;
    try {
      const data = await joinMeetingSession(roomCode, currentUser);
      setActiveRoom(data.meeting);
      setCurrentView('meeting-room');
    } catch {
      setCurrentView('join-meeting');
    }
  };

  const handleRoomEnded = (endedSession) => {
    setActiveRoom(null);
    if (endedSession?.intelligenceResult) {
      handleMeetingProcessed(endedSession.intelligenceResult);
      setCurrentView('results');
    } else {
      setSelectedHistorySession(endedSession);
      setCurrentView('history');
    }
  };

  if (!currentUser) {
    return (
      <AuthPage
        company={company}
        employees={employees}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <Layout
      currentView={currentView}
      onNavigate={setCurrentView}
      companyName={company?.name}
      hasActiveResult={Boolean(activeMeetingResult)}
      hasActiveRoom={Boolean(activeRoom)}
      currentUser={currentUser}
      onSignOut={handleSignOut}
    >
      {currentView === 'home' && (
        <HomeHub
          currentUser={currentUser}
          company={company}
          employees={employees}
          onNavigate={setCurrentView}
          onOpenRoom={handleOpenRoomByCode}
          onViewHistorySession={(session) => {
            setSelectedHistorySession(session);
            setCurrentView('history');
          }}
        />
      )}

      {currentView === 'start-meeting' && (
        <StartMeeting
          currentUser={currentUser}
          company={company}
          employees={employees}
          onRoomCreated={(room) => {
            setActiveRoom(room);
            setCurrentView('meeting-room');
          }}
          onBack={() => setCurrentView('home')}
        />
      )}

      {currentView === 'join-meeting' && (
        <JoinMeeting
          currentUser={currentUser}
          onJoinedRoom={(room) => {
            setActiveRoom(room);
            setCurrentView('meeting-room');
          }}
          onBack={() => setCurrentView('home')}
        />
      )}

      {currentView === 'meeting-room' && (
        <MeetingRoom
          initialMeeting={activeRoom}
          currentUser={currentUser}
          onMeetingEnded={handleRoomEnded}
          onLeaveRoom={() => {
            setActiveRoom(null);
            setCurrentView('home');
          }}
        />
      )}

      {currentView === 'history' && (
        <MeetingHistory
          initialSelectedMeeting={selectedHistorySession}
          onOpenResults={(result) => {
            setActiveMeetingResult(result);
            setCurrentView('results');
          }}
          onJoinRoom={handleOpenRoomByCode}
          onBack={() => setCurrentView('home')}
        />
      )}

      {currentView === 'dashboard' && (
        <Dashboard
          company={company}
          employees={employees}
          meetingsProcessedCount={processedMeetings.length}
          lastProcessedMeeting={activeMeetingResult || processedMeetings[0]}
          onNavigate={setCurrentView}
        />
      )}

      {currentView === 'company' && (
        <CompanySetup
          company={company}
          setCompany={setCompany}
          employees={employees}
          setEmployees={setEmployees}
        />
      )}

      {currentView === 'new-meeting' && (
        <MeetingCreation
          company={company}
          employees={employees}
          onMeetingProcessed={handleMeetingProcessed}
          onNavigate={setCurrentView}
        />
      )}

      {currentView === 'results' && (
        <MeetingResults
          result={activeMeetingResult}
          onNavigate={setCurrentView}
        />
      )}
    </Layout>
  );
}
