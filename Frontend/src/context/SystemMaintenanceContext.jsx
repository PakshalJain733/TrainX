import React, { createContext, useContext, useState, useEffect } from "react";
import { getApiBaseUrl, getAuthToken } from "../utils/api";

const initialMaintenanceConfig = {
  globalEmergencyMode: false,
  modules: {
    // 1. Auth & Security
    loginWithPassword: {
      key: "loginWithPassword",
      name: "Password & OTP Login System",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "Standard login authentication via registered email/otp and secure password hashing",
      message: "Password authentication is undergoing routine security upgrades.",
      updatedAt: "Just now",
    },
    loginWithOTP: {
      key: "loginWithOTP",
      name: "OTP Login System",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "Instant Email verification and one-time passcode (OTP) Email delivery authentication",
      message: "OTP authentication gateway is temporarily offline for maintenance.",
      updatedAt: "Just now",
    },
    emailSystem: {
      key: "emailSystem",
      name: "6-Digit Email OTP & Transactional Email Gateway",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "SMTP email dispatch gateway for registration 6-digit OTPs, instant verification code validation, login codes, password resets, and system notifications",
      message: "Email delivery & 6-digit OTP verification system is currently disabled by Super Admin maintenance policy.",
      updatedAt: "Just now",
    },
    userRegistration: {
      key: "userRegistration",
      name: "Self-Registration & Sign-Up Flow",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "New users account creation and validation portal",
      message: "Registration portal is temporarily paused for database maintenance.",
      updatedAt: "Just now",
    },
    passwordReset: {
      key: "passwordReset",
      name: "Password Recovery & Reset Modal",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "Self-service password reset, email recovery links, and profile password change modal",
      message: "Password recovery service is updating.",
      updatedAt: "Just now",
    },
    authSystem: {
      key: "authSystem",
      name: "JWT Authorization & Token Security Guard",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "Session token authorization, automatic token refresh, and role access security guard",
      message: "Authentication gateway is undergoing security maintenance.",
      updatedAt: "Just now",
    },
    preRegistrationCheck: {
      key: "preRegistrationCheck",
      name: "Administrator Pre-Registration Lookup Engine",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "Automatic lookup of pre-approved email rosters added by college administration",
      message: "Pre-registration verification lookup is temporarily updating.",
      updatedAt: "Just now",
    },

    // 2. Student Dashboard Features (Main Tabs & Small Sub-Features)
    studentDashboard: {
      key: "studentDashboard",
      name: "Overview",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Student main dashboard overview, quick stats, target career goal, and milestone summary card",
      message: "Student Workspace overview is undergoing scheduled platform upgrades.",
      updatedAt: "Just now",
    },
    aiRoadmaps: {
      key: "aiRoadmaps",
      name: "AI Roadmap",
      category: "Student Features",
      active: true,
      role: "Student",
      isUSP: true,
      description: "Personalized AI roadmap generation based on chosen career domain (Python, Web, AI/ML, DevOps)",
      message: "AI Roadmap Generator model is being recalibrated.",
      updatedAt: "Just now",
    },
    aiRoadmapUpdater: {
      key: "aiRoadmapUpdater",
      name: "AI Dynamic Roadmap Node Progress Tracker",
      category: "Student Features",
      active: true,
      role: "Student",
      isUSP: true,
      description: "Real-time updates to roadmap node milestones as students complete topics and coding tasks",
      message: "Dynamic roadmap tracker is updating.",
      updatedAt: "Just now",
    },
    aiInterviews: {
      key: "aiInterviews",
      name: "AI Interview",
      category: "Student Features",
      active: true,
      role: "Student",
      isUSP: true,
      description: "Technical mock interviews with automated AI feedback and grading",
      message: "AI Interview servers are performing routine maintenance.",
      updatedAt: "Just now",
    },
    aiInterviewCode: {
      key: "aiInterviewCode",
      name: "AI In-Interview Code Runner",
      category: "Student Features",
      active: true,
      role: "Student",
      isUSP: true,
      description: "Real-time coding playground and code correctness evaluation during AI interview sessions",
      message: "Interview coding sandbox is undergoing upgrades.",
      updatedAt: "Just now",
    },
    skillGapAnalysis: {
      key: "skillGapAnalysis",
      name: "Progress",
      category: "Student Features",
      active: true,
      role: "Student",
      isUSP: true,
      description: "Analysis identifying student weak areas, topic deficiencies, and skill radar breakdown",
      message: "Skill gap analysis engine is undergoing optimization.",
      updatedAt: "Just now",
    },
    studentSkillGaps: {
      key: "studentSkillGaps",
      name: "Detailed Skill Radar & Weak Areas",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Radar chart, weak concept breakdowns, and recommended practice drills",
      message: "Detailed skill radar view is under maintenance.",
      updatedAt: "Just now",
    },
    learningContent: {
      key: "learningContent",
      name: "Learning Content",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Study guides, faculty uploaded notes, PDF resources, and reference material",
      message: "Learning content repository is updating.",
      updatedAt: "Just now",
    },
    academicQuizzes: {
      key: "academicQuizzes",
      name: "Quiz",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "MCQs, timed test assessments, auto-grading, and detailed answer explanations",
      message: "Academic Quiz engine is currently offline for maintenance.",
      updatedAt: "Just now",
    },
    practiceCoding: {
      key: "practiceCoding",
      name: "Practice Hub",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Student Practice Hub with Coding Problems, Interview Questions, MCQs, General Practice plans, and daily streaks",
      message: "Practice Hub is currently under maintenance.",
      updatedAt: "Just now",
    },
    codingCompiler: {
      key: "codingCompiler",
      name: "Code Playground & Execution Sandbox",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Live C, C++, Java, Python, and JS code execution sandbox with real-time test case assertions",
      message: "Code execution sandbox is under maintenance.",
      updatedAt: "Just now",
    },
    attendance: {
      key: "attendance",
      name: "Attendance",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Subject & class attendance percentages, attendance log history, and defaulter warnings",
      message: "Attendance module sync is undergoing maintenance.",
      updatedAt: "Just now",
    },
    weeklyReports: {
      key: "weeklyReports",
      name: "Weekly Reports",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Weekly automated PDF performance reports summarizing quiz scores, coding progress, and skill gaps",
      message: "Weekly report generator is paused for maintenance.",
      updatedAt: "Just now",
    },
    mockDrives: {
      key: "mockDrives",
      name: "Placement Mock Drive & Aptitude Tests Tab",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Simulated campus recruitment tests, company aptitude rounds, and placement qualification scores",
      message: "Mock drive system is undergoing updates.",
      updatedAt: "Just now",
    },
    studentBatches: {
      key: "studentBatches",
      name: "Batches",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "View assigned batch details, class schedules, division information, and peer batch roster",
      message: "Batch portal is updating.",
      updatedAt: "Just now",
    },
    studentLeaderboard: {
      key: "studentLeaderboard",
      name: "Leaderboard",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Real-time class rankings based on coding points, solved problem counts, and active streaks",
      message: "Student Leaderboard is currently updating.",
      updatedAt: "Just now",
    },
    studentProgressAnalytics: {
      key: "studentProgressAnalytics",
      name: "Student Detailed Progress Analytics & Performance Radar Tab",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Comprehensive progress charts, speed metrics, quiz accuracy, and subject readiness breakdown",
      message: "Student analytics portal is under maintenance.",
      updatedAt: "Just now",
    },
    studentNotifications: {
      key: "studentNotifications",
      name: "Student Notification Center & Real-Time Alerts Tab",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Broadcast alerts, deadline reminders, test notifications, and mentor announcements",
      message: "Student Notification center is updating.",
      updatedAt: "Just now",
    },
    studentHelp: {
      key: "studentHelp",
      name: "Support Tickets",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Student support ticket submission, FAQ directory, and technical support inquiry form",
      message: "Student Helpdesk is currently under maintenance.",
      updatedAt: "Just now",
    },
    studentProfile: {
      key: "studentProfile",
      name: "Student Profile & Account Settings Tab",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Managing personal details, profile picture, avatar selection, and security settings",
      message: "Student Profile editor is undergoing updates.",
      updatedAt: "Just now",
    },
    studentAvatarSelector: {
      key: "studentAvatarSelector",
      name: "Student Custom Profile Avatar Selector",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Interactive 3D avatar & cartoon portrait picker for student profiles",
      message: "Avatar picker tool is under maintenance.",
      updatedAt: "Just now",
    },
    studentDarkMode: {
      key: "studentDarkMode",
      name: "Student Portal Dark / Light Theme Toggle",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Theme switcher allowing students to toggle between dark mode and sleek light mode",
      message: "Theme customization engine is updating.",
      updatedAt: "Just now",
    },
    studentSpeechToText: {
      key: "studentSpeechToText",
      name: "AI Interview Audio Speech Recognition & Mic Input",
      category: "Student Features",
      active: true,
      role: "Student",
      isUSP: true,
      description: "Live microphone audio capture and Web Speech-to-Text conversion for voice interviews",
      message: "Speech recognition service is under maintenance.",
      updatedAt: "Just now",
    },
    studentCodeHints: {
      key: "studentCodeHints",
      name: "Coding Practice AI Solution Hints & Explainer",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Interactive AI hints, time complexity analysis, and solution breakdowns for coding problems",
      message: "AI code explainer is updating.",
      updatedAt: "Just now",
    },
    studentDsaFilters: {
      key: "studentDsaFilters",
      name: "Coding Problem DSA Category & Difficulty Filters",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Filtering DSA practice challenges by Easy/Medium/Hard and topic tags (Arrays, Graphs, DP)",
      message: "Problem filter engine is under maintenance.",
      updatedAt: "Just now",
    },
    studentPdfDownloader: {
      key: "studentPdfDownloader",
      name: "Student PDF Progress Certificate & Weekly Audit Downloader",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "One-click export of verified PDF progress certificates and performance audits",
      message: "PDF download service is updating.",
      updatedAt: "Just now",
    },
    studentStreakTracker: {
      key: "studentStreakTracker",
      name: "Daily Coding Practice Activity Streak Counter",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Gamified streak counter highlighting consecutive days of active coding and quiz practice",
      message: "Streak counter service is under maintenance.",
      updatedAt: "Just now",
    },
    studentBatchSchedule: {
      key: "studentBatchSchedule",
      name: "Batch Lecture Timetable & Class Schedule Calendar",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Interactive weekly timetable showing scheduled lab sessions, lectures, and live workshops",
      message: "Class timetable widget is updating.",
      updatedAt: "Just now",
    },
    studentC2CEnrollment: {
      key: "studentC2CEnrollment",
      name: "Campus-to-Corporate (C2C) Special Course Registration",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Specialized C2C industry track enrollment and module access portal",
      message: "C2C registration portal is under maintenance.",
      updatedAt: "Just now",
    },
    studentQnaDiscussion: {
      key: "studentQnaDiscussion",
      name: "Topic-Wise Q&A Discussion Forum & Doubt Resolver",
      category: "Student Features",
      active: true,
      role: "Student",
      description: "Peer discussion board and faculty Q&A thread for solving academic doubts",
      message: "Q&A discussion forum is updating.",
      updatedAt: "Just now",
    },

    // 3. Mentor Features (Main Tabs & Small Sub-Features)
    mentorDashboard: {
      key: "mentorDashboard",
      name: "Overview",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Mentor Dashboard Overview, assigned batch progress, and pending student reviews",
      message: "Mentor Workspace is currently undergoing scheduled maintenance.",
      updatedAt: "Just now",
    },
    mentorStudents: {
      key: "mentorStudents",
      name: "Students",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "List of assigned students, academic filters, and individual student progress lookup",
      message: "Student directory is updating.",
      updatedAt: "Just now",
    },
    mentorLeaderboard: {
      key: "mentorLeaderboard",
      name: "Leaderboard",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Batch leaderboard ranking students by coding points, solved problem counts, and active streaks",
      message: "Mentor leaderboard is currently updating.",
      updatedAt: "Just now",
    },
    mentorRoadmaps: {
      key: "mentorRoadmaps",
      name: "Roadmaps",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      isUSP: true,
      description: "Faculty review, custom topic additions, and approval of student AI-generated roadmaps",
      message: "Roadmap review portal is under maintenance.",
      updatedAt: "Just now",
    },
    mentorAIInterviews: {
      key: "mentorAIInterviews",
      name: "AI Interviews",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      isUSP: true,
      description: "Listening to audio recordings, reviewing AI feedback, and overriding interview scores",
      message: "Interview audit portal is updating.",
      updatedAt: "Just now",
    },
    mentorSkillGaps: {
      key: "mentorSkillGaps",
      name: "Skill Gaps",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      isUSP: true,
      description: "Analyzing batch weak spots and assigning targeted remediation tasks",
      message: "Skill gap review system is under maintenance.",
      updatedAt: "Just now",
    },
    mentorAttendance: {
      key: "mentorAttendance",
      name: "Attendance",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Marking daily student attendance for theory and practical lab batches",
      message: "Attendance marker is undergoing updates.",
      updatedAt: "Just now",
    },
    defaulters: {
      key: "defaulters",
      name: "Defaulters",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      isUSP: true,
      description: "Low-attendance and low-performance student tracking, intervention workflows, and status tracking",
      message: "Defaulter tracking system is undergoing updates.",
      updatedAt: "Just now",
    },  
    mentorAssignments: {
      key: "mentorAssignments",
      name: "Faculty Homework & Assignment Grading Tab",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Creating custom assignments, collecting student submissions, and entering manual grades",
      message: "Assignments portal is updating.",
      updatedAt: "Just now",
    },
    mentorSessions: {
      key: "mentorSessions",
      name: "Live Interactive Session Scheduling Tab",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Scheduling live video sessions, posting meeting links, and managing Q&A agendas",
      message: "Session scheduling is under maintenance.",
      updatedAt: "Just now",
    },
    mentorStudyMaterial: {
      key: "mentorStudyMaterial",
      name: "Study Material",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Uploading PDF lectures, code samples, reference links, and batch resources",
      message: "Material uploader is undergoing updates.",
      updatedAt: "Just now",
    },
    mentorBroadcast: {
      key: "mentorBroadcast",
      name: "Mentor Batch Broadcast Notifications Tab",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Sending instant broadcast announcements to assigned student batches",
      message: "Broadcast notification system is updating.",
      updatedAt: "Just now",
    },
    mentorQuizzes: {
      key: "mentorQuizzes",
      name: "Quizzes",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Creating chapter-wise practice tests, setting answer keys, and managing quiz timers",
      message: "Mentor quiz authoring tool is under maintenance.",
      updatedAt: "Just now",
    },
    mentorPerformance: {
      key: "mentorPerformance",
      name: "Progress",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Detailed analytics of student test scores, coding speed, and attendance percentage",
      message: "Mentor analytics portal is updating.",
      updatedAt: "Just now",
    },
    mentorMockDrives: {
      key: "mentorMockDrives",
      name: "Mentor Placement Mock Drive Management Tab",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Coordinating placement drive rounds, mock interviews, and student evaluation entries",
      message: "Placement drive manager is under maintenance.",
      updatedAt: "Just now",
    },
    mentorWeeklyReports: {
      key: "mentorWeeklyReports",
      name: "Weekly Reports",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Generating and reviewing weekly batch progress PDF summaries for college management",
      message: "Mentor's weekly student report tool is updating.",
      updatedAt: "Just now",
    },
    mentorNotifications: {
      key: "mentorNotifications",
      name: "Mentor Notification Center & System Alerts Tab",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Receiving real-time notifications for student submission alerts and admin notices",
      message: "Mentor notification system is under maintenance.",
      updatedAt: "Just now",
    },
    mentorHelp: {
      key: "mentorHelp",
      name: "Support Ticket",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Mentor help center, technical support documentation, and issue reporting",
      message: "Mentor help center is updating.",
      updatedAt: "Just now",
    },
    mentorProfile: {
      key: "mentorProfile",
      name: "Mentor Profile & Account Settings Tab",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Mentor profile details, designation, subject expertise, and login password change",
      message: "Mentor profile editor is under maintenance.",
      updatedAt: "Just now",
    },
    mentorScoreOverride: {
      key: "mentorScoreOverride",
      name: "Manual AI Interview & Quiz Score Override Tool",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      isUSP: true,
      description: "Allowing mentors to manually edit and adjust AI interview and test grades",
      message: "Score override tool is under maintenance.",
      updatedAt: "Just now",
    },
    mentorDefaulterEscalation: {
      key: "mentorDefaulterEscalation",
      name: "Defaulter Escalation to Department Coordinator",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "One-click escalation of persistent defaulter students to department head",
      message: "Defaulter escalation workflow is under maintenance.",
      updatedAt: "Just now",
    },
    mentorBatchFilter: {
      key: "mentorBatchFilter",
      name: "Batch & Division Filter for Mentor Reports",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Filtering mentor dashboard reports by specific division (Div A, Div B, Div C)",
      message: "Division filter control is updating.",
      updatedAt: "Just now",
    },
    mentorLiveQnaRoom: {
      key: "mentorLiveQnaRoom",
      name: "Live Session Audience Q&A Room & Chat Control",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Moderating live student Q&A messages and controlling chat permissions during webinars",
      message: "Q&A chat control is under maintenance.",
      updatedAt: "Just now",
    },
    mentorRemarksLog: {
      key: "mentorRemarksLog",
      name: "Student Behavior & Counseling Remarks Logger",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Logging private faculty remarks, counseling notes, and disciplinary observations for students",
      message: "Remarks log system is updating.",
      updatedAt: "Just now",
    },
    mentorExportCsv: {
      key: "mentorExportCsv",
      name: "Mentor Batch Attendance & Grade CSV Exporter",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Exporting raw student attendance registers and test marks to Excel/CSV format",
      message: "CSV export tool is under maintenance.",
      updatedAt: "Just now",
    },

    // 4. Coordinator Features (Main Tabs & Small Sub-Features)
    coordinatorDashboard: {
      key: "coordinatorDashboard",
      name: "Overview",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Department overview, faculty workloads, student pass rates, and risk alerts",
      message: "Coordinator Workspace is temporarily offline for maintenance.",
      updatedAt: "Just now",
    },
    coordinatorBatches: {
      key: "coordinatorBatches",
      name: "Batches",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Department batch allocations, division setups, and mentor assignments",
      message: "Batch management is updating.",
      updatedAt: "Just now",
    },
    coordinatorStudents: {
      key: "coordinatorStudents",
      name: "Students",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Department student directory, roll numbers, and academic records",
      message: "Student roster is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorPerformances: {
      key: "coordinatorPerformances",
      name: "Performances",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Department assessment scores, coding accuracy averages, and batch comparisons",
      message: "Performance analytics portal is updating.",
      updatedAt: "Just now",
    },
    coordinatorInterviewPerformance: {
      key: "coordinatorInterviewPerformance",
      name: "Department AI Interview  Analytics Tab",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "AI interview completion rates and technical fluency scores across department batches",
      message: "Interview analytics is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorStudentsNeedImprovement: {
      key: "coordinatorStudentsNeedImprovement",
      name: "Academic Support",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Automated list of students scoring under threshold with intervention assignment controls",
      message: "Intervention tracker is updating.",
      updatedAt: "Just now",
    },
    coordinatorAttendance: {
      key: "coordinatorAttendance",
      name: "Attendance Governance",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Reviewing department-wide daily attendance registers and defaulter counts",
      message: "Attendance sync is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorMentors: {
      key: "coordinatorMentors",
      name: "Mentors",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Managing department mentors, assigning subject modules, and tracking mentor activity",
      message: "Mentors directory is updating.",
      updatedAt: "Just now",
    },
    coordinatorRequests: {
      key: "coordinatorRequests",
      name: "Requests & Approvals",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Approving student batch transfer requests, leave applications, and re-test permissions",
      message: "Requests workflow is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorBroadcast: {
      key: "coordinatorBroadcast",
      name: "Broadcast Notice Center",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Sending official department announcements to students and mentors",
      message: "Broadcast center is updating.",
      updatedAt: "Just now",
    },
    coordinatorHelp: {
      key: "coordinatorHelp",
      name: "Support Ticket",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Coordinator documentation, ticket escalation to College Admin, and system guides",
      message: "Coordinator support portal is updating.",
      updatedAt: "Just now",
    },
    coordinatorProfile: {
      key: "coordinatorProfile",
      name: "Coordinator Profile & Department Credentials Tab",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Coordinator personal details, department head credentials, and password security",
      message: "Coordinator profile page is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorRetestApproval: {
      key: "coordinatorRetestApproval",
      name: "Student Re-Test & Special Assessment Approval Workflow",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Granting re-test access to students absent during official examination windows",
      message: "Re-test approval workflow is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorMentorWorkload: {
      key: "coordinatorMentorWorkload",
      name: "Mentor Workload & Batch Allocation Balancer",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Visualizing mentor student load and rebalancing batch assignments across department faculty",
      message: "Mentor workload balancer is updating.",
      updatedAt: "Just now",
    },
    coordinatorBatchCapacity: {
      key: "coordinatorBatchCapacity",
      name: "Division Capacity Limits",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Setting max student limits per division (A, B, C) and auto-assigning student roll IDs",
      message: "Division capacity manager is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorRiskAlerts: {
      key: "coordinatorRiskAlerts",
      name: "Automated Department At-Risk Student Warning System",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Algorithmic flagging of students with falling attendance, failing quiz scores, or inactive coding",
      message: "Risk warning system is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorCustomNotice: {
      key: "coordinatorCustomNotice",
      name: "Department Noticeboard Banner Customizer",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Pinning priority exam alerts and assignment deadlines to department student dashboards",
      message: "Noticeboard customizer is updating.",
      updatedAt: "Just now",
    },

    // 5. College Admin Features (Main Tabs & Small Sub-Features)
    adminDashboard: {
      key: "adminDashboard",
      name: "Overview",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "College overview, overall pass rates, active department counts, and institutional metrics",
      message: "College Admin portal is undergoing maintenance.",
      updatedAt: "Just now",
    },
    manageUsers: {
      key: "manageUsers",
      name: "Manage Users",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Managing college students, coordinators, and mentors, editing profiles and role permissions",
      message: "User Management portal is under maintenance.",
      updatedAt: "Just now",
    },
    adminBulkUserImport: {
      key: "adminBulkUserImport",
      name: "Bulk Student & Faculty CSV Import Tool Tab",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Uploading CSV rosters for automatic user account creation and password generation",
      message: "CSV Import tool is under maintenance.",
      updatedAt: "Just now",
    },
    adminBatches: {
      key: "adminBatches",
      name: "Batches",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Creating academic batches (2025, 2026, 2027), assigning departments and capacity limits",
      message: "Batches setup portal is updating.",
      updatedAt: "Just now",
    },
    adminDepartments: {
      key: "adminDepartments",
      name: "Departments",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Managing college engineering streams (CS, IT, AIML, DS, EXTC) and HOD assignments",
      message: "Departments manager is under maintenance.",
      updatedAt: "Just now",
    },
    adminAttendance: {
      key: "adminAttendance",
      name: "Attendance",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Bulk uploading college attendance registers and biometrics sync",
      message: "Attendance register upload is under maintenance.",
      updatedAt: "Just now",
    },
    adminLearningContent: {
      key: "adminLearningContent",
      name: "Manage Content",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Managing college-wide syllabus materials, course outlines, and shared assets",
      message: "Syllabus repository is updating.",
      updatedAt: "Just now",
    },
    adminQuizzes: {
      key: "adminQuizzes",
      name: "Manage Quizzes",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Authoring college-level examinations, setting question banks, time limits, and pass marks",
      message: "Test authoring tool is under maintenance.",
      updatedAt: "Just now",
    },
    adminPracticeProblems: {
      key: "adminPracticeProblems",
      name: "Practice Hub",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Creating and managing independent Practice Plans (Coding Problems, Interview Questions, MCQs, General Practice) and bulk upload templates",
      message: "Practice Hub management is currently under maintenance.",
      updatedAt: "Just now",
    },
    adminBroadcast: {
      key: "adminBroadcast",
      name: "Broadcast Notice",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Publishing official institutional notices, exam schedules, and holiday broadcasts",
      message: "Broadcast system is under maintenance.",
      updatedAt: "Just now",
    },
    adminProgress: {
      key: "adminProgress",
      name: "Student Progress",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Department performance comparisons, placement readiness scores, and audit summaries",
      message: "Institutional analytics is updating.",
      updatedAt: "Just now",
    },
    adminDefaulters: {
      key: "adminDefaulters",
      name: "Defaulters & Performance Risk Queue",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Reviewing mentor defaulter nominations, approving or rejecting requests, filtering by risk level, and exporting defaulter reports",
      message: "Defaulters & Performance Risk Queue is under maintenance.",
      updatedAt: "Just now",
    },
    adminReports: {
      key: "adminReports",
      name: "Reports",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Generating attendance, mentor-wise, student-wise, and assessment Excel reports with filters",
      message: "Institutional Reports module is under maintenance.",
      updatedAt: "Just now",
    },
    adminLiveSessions: {
      key: "adminLiveSessions",
      name: "Online Sessions",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Scheduling and managing live online training sessions, meeting links, and batch attendance",
      message: "Online Sessions management is under maintenance.",
      updatedAt: "Just now",
    },
    adminMockDrives: {
      key: "adminMockDrives",
      name: "College Placement Drive & Company Setup Tab",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Configuring campus recruitment drives, company eligibility criteria, and interview dates",
      message: "College placement setup is updating.",
      updatedAt: "Just now",
    },
    adminC2CEnrollments: {
      key: "adminC2CEnrollments",
      name: "Trainings & Enrollments",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Managing C2C student enrollment rosters, partner company training modules, and batch locks",
      message: "C2C program manager is under maintenance.",
      updatedAt: "Just now",
    },
    adminApproveUsers: {
      key: "adminApproveUsers",
      name: "Approve Users",
      category: "College Admin",
      active: false,
      role: "College Admin",
      description: "Reviewing and approving newly registered student and mentor accounts before granting platform login",
      message: "Registration approval workflow is disabled. All accounts are auto-approved.",
      updatedAt: "Just now",
    },
    adminHelp: {
      key: "adminHelp",
      name: "Support Tickets",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Submitting high-priority institutional tickets to platform operations",
      message: "Admin support center is under maintenance.",
      updatedAt: "Just now",
    },
    adminProfile: {
      key: "adminProfile",
      name: "College Admin Profile & Institutional Logo/Branding Settings Tab",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "College administrator profile, institutional branding, logo upload, and contact info",
      message: "College admin profile is updating.",
      updatedAt: "Just now",
    },
    adminUserLocking: {
      key: "adminUserLocking",
      name: "User Account Lock, Temporary Suspension & Unlock Switch",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Instantly locking compromised or suspended student/mentor accounts across the college",
      message: "User lock control is under maintenance.",
      updatedAt: "Just now",
    },
    adminRoleEscalation: {
      key: "adminRoleEscalation",
      name: "Local Role Escalation & Demotion (Student ↔ Mentor ↔ Coordinator)",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Promoting faculty to Coordinator or demoting user roles within the institutional domain",
      message: "Role escalation manager is updating.",
      updatedAt: "Just now",
    },
    adminPasswordResetLink: {
      key: "adminPasswordResetLink",
      name: "Manual Password Reset Link Dispatcher for Users",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Triggering automated password reset emails for students or faculty with forgotten passwords",
      message: "Password reset dispatcher is under maintenance.",
      updatedAt: "Just now",
    },
    adminCollegeBranding: {
      key: "adminCollegeBranding",
      name: "Institutional Logo, Banner & Theme Color Customizer",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Uploading college logos, header banners, and customizing portal accent themes",
      message: "Branding customizer is updating.",
      updatedAt: "Just now",
    },
    adminAttendanceThreshold: {
      key: "adminAttendanceThreshold",
      name: "Defaulter Attendance Percentage Threshold Setter",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Configuring mandatory minimum attendance percentage (e.g., 75%) for defaulter auto-flagging",
      message: "Attendance threshold tool is under maintenance.",
      updatedAt: "Just now",
    },
    adminSystemBackupExport: {
      key: "adminSystemBackupExport",
      name: "College User Data & Academic Records Backup Exporter",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Exporting full institutional backups of student grades, attendance logs, and user credentials",
      message: "Data backup exporter is under maintenance.",
      updatedAt: "Just now",
    },
    adminWeeklyReports: {
      key: "adminWeeklyReports",
      name: "Weekly Reports",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Reviewing weekly batch progress, syllabus coverage audits, and mentor attendance tracking",
      message: "Weekly reports audit is under maintenance.",
      updatedAt: "Just now",
    },
    adminLeaderboard: {
      key: "adminLeaderboard",
      name: "Leaderboard",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "Displaying campus rankings, coding points, quiz achievements, and top performers",
      message: "College leaderboard is under maintenance.",
      updatedAt: "Just now",
    },

    // 5b. Coordinator & Mentor Missing Features
    coordinatorLeaderboard: {
      key: "coordinatorLeaderboard",
      name: "Leaderboard",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Department-wide student leaderboard ranking by coding points, quiz scores, and active streaks",
      message: "Department leaderboard is currently updating.",
      updatedAt: "Just now",
    },
    mentorBatches: {
      key: "mentorBatches",
      name: "Batches",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Viewing and managing assigned student batches, division schedules, and batch progress",
      message: "Mentor Batch Management is under maintenance.",
      updatedAt: "Just now",
    },
    mentorCodingPractice: {
      key: "mentorCodingPractice",
      name: "Practice Hub",
      category: "Mentor Features",
      active: true,
      role: "Mentor",
      description: "Managing Practice Hub plans, reviewing student submissions, problem-wise progress, and judge results",
      message: "Mentor Practice Hub is currently under maintenance.",
      updatedAt: "Just now",
    },
    adminCareerGatewaySync: {
      key: "adminCareerGatewaySync",
      name: "Career Gateway Sync",
      category: "College Admin",
      active: true,
      role: "College Admin",
      description: "On-demand bi-directional sync between TrainX training records and Career Gateway placement portal",
      message: "Career Gateway Sync is currently undergoing scheduled maintenance.",
      updatedAt: "Just now",
    },

    // 5c. Coordinator (continued)
    coordinatorPlacement: {
      key: "coordinatorPlacement",
      name: "Coordinator Campus Placement Drives & Company Mapping Tab",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Coordinating recruitment drives, eligible student shortlists, and placement interview schedules",
      message: "Placement coordination is under maintenance.",
      updatedAt: "Just now",
    },
    coordinatorNotifications: {
      key: "coordinatorNotifications",
      name: "Department Notifications Center & Notice Broadcast Tab",
      category: "Coordinator Features",
      active: true,
      role: "Coordinator",
      description: "Department alert dispatches, real-time student notifications, and academic deadline broadcasts",
      message: "Department notifications center is under maintenance.",
      updatedAt: "Just now",
    },

    // 5c. Public Training Registration Feature
    trainingRegistration: {
      key: "trainingRegistration",
      name: "Public Training & Corporate Course Registration Portal",
      category: "Auth & Security",
      active: true,
      role: "All Roles",
      description: "Public landing and registration portal for students and corporate trainees enrolling in campus training programs",
      message: "Training registration portal is currently undergoing scheduled maintenance.",
      updatedAt: "Just now",
    },

    // 6. Super Admin Workspace Features (Global Enterprise Governance)
    superAdminOverview: {
      key: "superAdminOverview",
      name: "Overview",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Global system metrics, active institutions, total enrolled students, and enterprise KPI overview",
      message: "Super Admin Overview is undergoing platform upgrades.",
      updatedAt: "Just now",
    },
    superAdminColleges: {
      key: "superAdminColleges",
      name: "Colleges",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Onboarding campus colleges, configuring departments, and managing institutional representatives",
      message: "College Management portal is undergoing maintenance.",
      updatedAt: "Just now",
    },
    superAdminBatches: {
      key: "superAdminBatches",
      name: "Global Batch Setup & Curriculum Master Governance Tab",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "System-wide batch creation, cross-college academic calendars, and multi-tenant batch tracking",
      message: "Global Batch Management is under maintenance.",
      updatedAt: "Just now",
    },
    superAdminUsers: {
      key: "superAdminUsers",
      name: "Manage Users",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Provisioning campus administrator accounts, role modifications, and issuing invitation registration tokens",
      message: "Global User Management is under maintenance.",
      updatedAt: "Just now",
    },
    superAdminApproveUsers: {
      key: "superAdminApproveUsers",
      name: "Approve Registration",
      category: "Super Admin",
      active: false,
      role: "Super Admin",
      description: "Reviewing and approving newly registered college admins, department heads, and institutional representatives",
      message: "Admin Registration Approval workflow is disabled. All accounts are auto-approved.",
      updatedAt: "Just now",
    },
    superAdminFeatureSwitches: {
      key: "superAdminFeatureSwitches",
      name: "Feature Switches",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Granular master switches to toggle individual sub-features, maintenance notices, and emergency lockouts",
      message: "Feature Switches panel is undergoing maintenance.",
      updatedAt: "Just now",
    },
    superAdminTickets: {
      key: "superAdminTickets",
      name: "Support Tickets",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Reviewing and resolving cross-campus support tickets, bug escalations, and administrator assistance inquiries",
      message: "Global Ticket Desk is under maintenance.",
      updatedAt: "Just now",
    },
    superAdminSystemHealth: {
      key: "superAdminSystemHealth",
      name: "System Health",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Real-time CPU/memory loads, database connection latency, API response times, and automated health checks",
      message: "System Health Telemetry is under maintenance.",
      updatedAt: "Just now",
    },
    superAdminPerformance: {
      key: "superAdminPerformance",
      name: "Cross-Institution Coding & AI Performance Benchmarks Tab",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Aggregated performance metrics across coding compiler, AI mock interviews, and skill-gap readiness across colleges",
      message: "Performance Benchmarking is under maintenance.",
      updatedAt: "Just now",
    },
    superAdminBroadcast: {
      key: "superAdminBroadcast",
      name: "System-Wide Emergency Notice Broadcast Alert System",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Publishing urgent cross-campus announcements, security alerts, and system-wide emergency notices",
      message: "Global Broadcast System is under maintenance.",
      updatedAt: "Just now",
    },
    superAdminProfile: {
      key: "superAdminProfile",
      name: "Super Admin Master Profile & Security Controls Tab",
      category: "Super Admin",
      active: true,
      role: "Super Admin",
      description: "Master administrative profile, security keys, and access logs",
      message: "Super Admin Profile is undergoing maintenance.",
      updatedAt: "Just now",
    },

    // 7. Trainer Features
    trainerOverview: {
      key: "trainerOverview",
      name: "Trainer Overview & Performance Metrics",
      category: "Trainer Features",
      active: true,
      role: "Trainer",
      description: "Real-time trainer analytics dashboard tracking assigned batches, completion velocity, and pass rates",
      message: "Trainer Overview analytics is temporarily unavailable during scheduled maintenance.",
      updatedAt: "Just now",
    },
    trainerBatches: {
      key: "trainerBatches",
      name: "Trainer Batches & Student Roster",
      category: "Trainer Features",
      active: true,
      role: "Trainer",
      description: "Assigned training batch rosters, student member profiles, batch schedules, and attendance metrics",
      message: "Trainer batch management is temporarily under maintenance.",
      updatedAt: "Just now",
    },
    trainerTasks: {
      key: "trainerTasks",
      name: "Batch Tasks & Programming Assignments",
      category: "Trainer Features",
      active: true,
      role: "Trainer",
      description: "Create, publish, schedule, and configure programming problems and coding assignments for trainer batches",
      message: "Batch Task assignment tool is undergoing routine maintenance.",
      updatedAt: "Just now",
    },
    trainerSubmissions: {
      key: "trainerSubmissions",
      name: "Student Code Submissions & Evaluation",
      category: "Trainer Features",
      active: true,
      role: "Trainer",
      description: "Review student source code submissions, test case run outputs, scores, and grading feedback",
      message: "Student Submissions evaluation portal is updating.",
      updatedAt: "Just now",
    },
    trainerLeaderboard: {
      key: "trainerLeaderboard",
      name: "Trainer Batch Leaderboard",
      category: "Trainer Features",
      active: true,
      role: "Trainer",
      description: "Batch student rankings, score percentiles, top performers, and problem completion leaderboards",
      message: "Trainer leaderboard rankings are temporarily undergoing calculation updates.",
      updatedAt: "Just now",
    },
    trainerProfile: {
      key: "trainerProfile",
      name: "Trainer Profile & Account Settings",
      category: "Trainer Features",
      active: true,
      role: "Trainer",
      description: "Trainer credentials, bio, contact details, assigned specializations, and password management",
      message: "Trainer profile settings are undergoing maintenance.",
      updatedAt: "Just now",
    },
    trainerHelp: {
      key: "trainerHelp",
      name: "Trainer Support & Help Desk",
      category: "Trainer Features",
      active: true,
      role: "Trainer",
      description: "Submit trainer issue tickets, platform assistance requests, and system incident reports",
      message: "Trainer Help & Support ticketing is temporarily offline.",
      updatedAt: "Just now",
    },
  },
};

const SystemMaintenanceContext = createContext(null);

const KEY_ALIASES = {
  leaderboard: "studentLeaderboard",
  attendance: "attendance",
  roadmaps: "aiRoadmaps",
  roadmap: "aiRoadmaps",
  interview: "aiInterviews",
  interviews: "aiInterviews",
  quiz: "academicQuizzes",
  quizzes: "academicQuizzes",
  practice: "practiceCoding",
  "practice-hub": "practiceCoding",
  compiler: "codingCompiler",
  "coding-platform": "codingCompiler",
  progress: "skillGapAnalysis",
  "ai-interview": "aiInterviews",
  adminC2C: "adminC2CEnrollments",
  adminWeeklyReports: "adminWeeklyReports",
  adminReports: "adminReports",
  adminLiveSessions: "adminLiveSessions",
  adminLeaderboard: "adminLeaderboard",
  adminBulkUserImport: "adminApproveUsers",
  coordinatorPlacement: "coordinatorPlacement",
  coordinatorNotifications: "coordinatorNotifications",
  coordinatorLeaderboard: "coordinatorLeaderboard",
  mentorBatches: "mentorBatches",
  mentorCodingPractice: "mentorCodingPractice",
  adminCareerGatewaySync: "adminCareerGatewaySync",
  "career-gateway": "adminCareerGatewaySync",
  superAdminMaintenance: "superAdminFeatureSwitches",
  superAdminFeatureSwitches: "superAdminFeatureSwitches",
  trainerBatches: "trainerBatches",
  trainerLeaderboard: "trainerLeaderboard",
  trainerTasks: "trainerTasks",
  trainerSubmissions: "trainerSubmissions",
  trainerHelp: "trainerHelp",
  trainerOverview: "trainerOverview",
  trainerProfile: "trainerProfile",
  register: "userRegistration",
  registration: "userRegistration",
  selfRegistration: "userRegistration",
  userRegistration: "userRegistration",
  signUp: "userRegistration",
  signup: "userRegistration",
};

const SWITCH_STORAGE_KEY = "system_switch_states";

// Merges switch booleans and messages into code-defined initialMaintenanceConfig.
// Never caches or overrides module definitions, names, or descriptions from code!
function applySwitchState(baseConfig, savedState) {
  if (!savedState || typeof savedState !== "object") return baseConfig;
  const rawSwitches = savedState.switches || (savedState.modules ? {} : savedState);
  const rawEnabledSwitches = savedState.enabledSwitches || {};
  const rawModules = savedState.modules || {};
  const messages = savedState.messages || {};
  const emergency = typeof savedState.emergency === "boolean"
    ? savedState.emergency
    : (typeof savedState.globalEmergencyMode === "boolean" ? savedState.globalEmergencyMode : baseConfig.globalEmergencyMode);

  const nextModules = { ...baseConfig.modules };
  Object.keys(nextModules).forEach((k) => {
    // 1. Check direct key
    let sw = rawSwitches[k];
    let en = rawEnabledSwitches[k];

    // 2. Check in modules object if present
    if (sw === undefined && rawModules[k]) {
      sw = typeof rawModules[k].active === "boolean"
        ? rawModules[k].active
        : (typeof rawModules[k].is_active === "boolean" ? rawModules[k].is_active : (rawModules[k].is_active === 0 ? false : undefined));
    }
    if (en === undefined && rawModules[k]) {
      en = typeof rawModules[k].enabled === "boolean"
        ? rawModules[k].enabled
        : (typeof rawModules[k].is_enabled === "boolean" ? rawModules[k].is_enabled : (rawModules[k].is_enabled === 0 ? false : undefined));
    }

    // 3. Check alias keys
    if (sw === undefined) {
      for (const [aliasKey, targetKey] of Object.entries(KEY_ALIASES)) {
        if (targetKey === k && rawSwitches[aliasKey] !== undefined) {
          sw = rawSwitches[aliasKey];
          break;
        }
      }
    }
    if (en === undefined) {
      for (const [aliasKey, targetKey] of Object.entries(KEY_ALIASES)) {
        if (targetKey === k && rawEnabledSwitches[aliasKey] !== undefined) {
          en = rawEnabledSwitches[aliasKey];
          break;
        }
      }
    }

    const msg = messages[k] || (rawModules[k]?.message);
    if (typeof sw === "boolean" || sw === 0 || sw === 1 || typeof en === "boolean" || en === 0 || en === 1 || msg !== undefined) {
      nextModules[k] = {
        ...nextModules[k],
        ...(sw !== undefined ? { active: sw === 1 || sw === true || sw === 'true' } : {}),
        ...(en !== undefined ? { enabled: en === 1 || en === true || en === 'true' } : {}),
        ...(msg !== undefined ? { message: msg } : {}),
      };
    }
  });

  return {
    ...baseConfig,
    globalEmergencyMode: emergency,
    modules: nextModules,
  };
}

// Extracts only boolean switch states and custom messages (never module titles/descriptions)
function extractSwitchState(cfg) {
  const switches = {};
  const enabledSwitches = {};
  const messages = {};
  if (cfg && cfg.modules) {
    Object.keys(cfg.modules).forEach((k) => {
      const m = cfg.modules[k];
      if (m) {
        switches[k] = Boolean(m.active);
        enabledSwitches[k] = m.enabled !== false;
        if (m.message) {
          messages[k] = m.message;
        }
      }
    });
  }
  return {
    emergency: Boolean(cfg?.globalEmergencyMode),
    switches,
    enabledSwitches,
    messages,
  };
}

function getAuthHeader() {
  const token = getAuthToken();
  if (!token) return {};
  return { Authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}` };
}

export function SystemMaintenanceProvider({ children }) {
  // Driven directly by code definition in initialMaintenanceConfig,
  // overlaid with active switch states from storage (zero cached module objects).
  const [config, setConfig] = useState(() => {
    try {
      const raw = localStorage.getItem(SWITCH_STORAGE_KEY) || sessionStorage.getItem(SWITCH_STORAGE_KEY);
      if (raw) {
        return applySwitchState(initialMaintenanceConfig, JSON.parse(raw));
      }
    } catch (e) {}
    return initialMaintenanceConfig;
  });

  // Sync with runtime state, localStorage, cross-tab events & backend database
  const saveConfig = (newConfig) => {
    setConfig(newConfig);
    const switchState = extractSwitchState(newConfig);

    try {
      const serialized = JSON.stringify(switchState);
      localStorage.setItem(SWITCH_STORAGE_KEY, serialized);
      sessionStorage.setItem(SWITCH_STORAGE_KEY, serialized);
      window.dispatchEvent(new CustomEvent("system_maintenance_changed", { detail: newConfig }));
    } catch (e) {}

    fetch(`${getApiBaseUrl()}/shared-content`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify({
        type: 'maintenance',
        title: 'System Maintenance Configuration',
        data: {
          ...switchState,
          globalEmergencyMode: newConfig.globalEmergencyMode,
          modules: newConfig.modules,
        },
        status: 'Active'
      })
    }).catch(err => console.warn('Failed to sync maintenance config to backend:', err));
  };

  // Dedicated server synchronization helper that can be called anywhere (e.g. on login page mount)
  const refreshSwitches = async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/feature-switches?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          ...getAuthHeader(),
        },
      });
      if (res.ok) {
        const json = await res.json();
        const serverData = json?.data;
        if (serverData && typeof serverData === "object" && (serverData.switches || serverData.modules)) {
          setConfig((prev) => {
            const updated = applySwitchState(prev, serverData);
            try {
              const switchState = extractSwitchState(updated);
              localStorage.setItem(SWITCH_STORAGE_KEY, JSON.stringify(switchState));
              sessionStorage.setItem(SWITCH_STORAGE_KEY, JSON.stringify(switchState));
            } catch (e) {}
            return updated;
          });
          return serverData;
        }
      }
    } catch (err) {
      // Fallback to shared-content endpoint if needed
      try {
        const fbRes = await fetch(`${getApiBaseUrl()}/shared-content?type=maintenance&_t=${Date.now()}`, {
          cache: 'no-store',
          headers: getAuthHeader(),
        });
        if (fbRes.ok) {
          const json = await fbRes.json();
          const serverData = json?.data?.[0]?.data;
          if (serverData && typeof serverData === "object") {
            setConfig((prev) => {
              const updated = applySwitchState(prev, serverData);
              try {
                const switchState = extractSwitchState(updated);
                localStorage.setItem(SWITCH_STORAGE_KEY, JSON.stringify(switchState));
                sessionStorage.setItem(SWITCH_STORAGE_KEY, JSON.stringify(switchState));
              } catch (e) {}
              return updated;
            });
            return serverData;
          }
        }
      } catch (_) {}
    }
  };

  useEffect(() => {
    refreshSwitches();

    // 2. Cross-tab real-time sync via storage event
    const handleStorageChange = (e) => {
      if (e.key === SWITCH_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setConfig((prev) => applySwitchState(prev, parsed));
        } catch (_) {}
      }
    };

    // 3. Intra-window custom event listener
    const handleCustomChange = (e) => {
      if (e.detail) {
        setConfig(e.detail);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("system_maintenance_changed", handleCustomChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("system_maintenance_changed", handleCustomChange);
    };
  }, []);

  // Module state checker helper (true only if neither switched off nor in maintenance)
  const isModuleActive = (moduleKey) => {
    if (config.globalEmergencyMode) return false;
    if (!moduleKey) return true;
    const resolvedKey = KEY_ALIASES[moduleKey] || moduleKey;
    const mod = config.modules[resolvedKey] || config.modules[moduleKey];
    return mod ? Boolean(mod.active) && mod.enabled !== false : true;
  };

  // Module enabled checker (false only when explicitly switched off, independent of maintenance)
  const isModuleEnabled = (moduleKey) => {
    if (!moduleKey) return true;
    const resolvedKey = KEY_ALIASES[moduleKey] || moduleKey;
    const mod = config.modules[resolvedKey] || config.modules[moduleKey];
    return mod ? mod.enabled !== false : true;
  };

  // Get module configuration details for maintenance screen
  const getModuleConfig = (moduleKey) => {
    const resolvedKey = KEY_ALIASES[moduleKey] || moduleKey;
    const mod = config.modules[resolvedKey] || config.modules[moduleKey];
    if (!mod) {
      return {
        key: moduleKey || 'system',
        name: "Module Maintenance",
        category: "Platform System",
        role: "All Roles",
        message: "This section is currently undergoing maintenance by the platform engineering team.",
        updatedAt: "Active",
      };
    }
    return mod;
  };

  // Toggle single module ON or OFF (feature disabled, not maintenance)
  const toggleModuleEnabled = (moduleKey) => {
    const resolvedKey = KEY_ALIASES[moduleKey] || moduleKey;
    const mod = config.modules[resolvedKey] || config.modules[moduleKey];
    if (!mod) return;
    const nextEnabled = mod.enabled === false ? true : false;
    const nextConfig = {
      ...config,
      modules: {
        ...config.modules,
        [resolvedKey]: {
          ...mod,
          enabled: nextEnabled,
          updatedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      },
    };
    saveConfig(nextConfig);

    try {
      fetch(`${getApiBaseUrl()}/feature-switches/toggle`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify({
          feature_key: resolvedKey,
          is_enabled: nextEnabled,
          feature_name: mod.name,
          category: mod.category,
        })
      })
        .then(res => {
          if (!res.ok) console.warn('Feature enabled toggle response not OK:', res.status);
        })
        .catch(err => console.warn('Failed to sync feature enabled switch to DB:', err));
    } catch (_) {}
  };

  // Toggle single module Maintenance ON (active=false) or OFF (active=true)
  const toggleModule = (moduleKey) => {
    const resolvedKey = KEY_ALIASES[moduleKey] || moduleKey;
    const mod = config.modules[resolvedKey] || config.modules[moduleKey];
    if (!mod) return;
    const nextActive = !mod.active; // true if was false, false if was true
    const nextConfig = {
      ...config,
      modules: {
        ...config.modules,
        [resolvedKey]: {
          ...mod,
          active: nextActive,
          updatedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      },
    };
    saveConfig(nextConfig);

    // Save directly to MySQL database table feature_switches:
    // When ON -> is_active = true (1) in database
    // When OFF -> is_active = false (0) in database
    try {
      fetch(`${getApiBaseUrl()}/feature-switches/toggle`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify({
          feature_key: resolvedKey,
          is_active: nextActive, // true or false in database
          feature_name: mod.name,
          category: mod.category,
        })
      })
        .then(res => {
          if (!res.ok) console.warn('Feature switch toggle response not OK:', res.status);
        })
        .catch(err => console.warn('Failed to sync feature switch to DB:', err));
    } catch (_) {}
  };

  // Update maintenance message for a module in database
  const updateModuleMessage = (moduleKey, message) => {
    const resolvedKey = KEY_ALIASES[moduleKey] || moduleKey;
    const mod = config.modules[resolvedKey] || config.modules[moduleKey];
    if (!mod) return;
    const nextConfig = {
      ...config,
      modules: {
        ...config.modules,
        [resolvedKey]: {
          ...mod,
          message,
          updatedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      },
    };
    saveConfig(nextConfig);

    try {
      fetch(`${getApiBaseUrl()}/feature-switches/notice`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify({
          feature_key: resolvedKey,
          notice_message: message,
        })
      }).catch(() => {});
    } catch (_) {}
  };

  // Master Global Emergency Maintenance Switch in database
  const toggleGlobalEmergencyMode = () => {
    const nextEmergency = !config.globalEmergencyMode;
    saveConfig({
      ...config,
      globalEmergencyMode: nextEmergency,
    });

    try {
      fetch(`${getApiBaseUrl()}/feature-switches/emergency`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify({ globalEmergencyMode: nextEmergency })
      }).catch(() => {});
    } catch (_) {}
  };

  // Turn all modules ON (is_active = true / 1 in database)
  const turnAllModulesOn = () => {
    const updatedModules = { ...config.modules };
    Object.keys(updatedModules).forEach((k) => {
      updatedModules[k] = {
        ...updatedModules[k],
        active: true,
        enabled: true,
        updatedAt: "Just now",
      };
    });
    saveConfig({
      ...config,
      globalEmergencyMode: false,
      modules: updatedModules,
    });

    try {
      fetch(`${getApiBaseUrl()}/feature-switches/restore-all`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
      }).catch(() => {});
    } catch (_) {}
  };

  // Reset to initial full list
  const resetToFullDefault = () => {
    try {
      localStorage.removeItem(SWITCH_STORAGE_KEY);
      sessionStorage.removeItem(SWITCH_STORAGE_KEY);
    } catch (e) {}
    saveConfig(initialMaintenanceConfig);

    try {
      fetch(`${getApiBaseUrl()}/feature-switches/restore-all`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
      }).catch(() => {});
    } catch (_) {}
  };

  return (
    <SystemMaintenanceContext.Provider
      value={{
        config,
        isModuleActive,
        isModuleEnabled,
        getModuleConfig,
        toggleModule,
        toggleModuleEnabled,
        updateModuleMessage,
        toggleGlobalEmergencyMode,
        turnAllModulesOn,
        resetToFullDefault,
        refreshSwitches,
      }}
    >
      {children}
    </SystemMaintenanceContext.Provider>
  );
}

export function useSystemMaintenance() {
  const ctx = useContext(SystemMaintenanceContext);
  if (!ctx) {
    throw new Error("useSystemMaintenance must be used within SystemMaintenanceProvider");
  }
  return ctx;
}
