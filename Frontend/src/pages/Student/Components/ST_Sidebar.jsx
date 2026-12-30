import { Link, useLocation } from "react-router-dom";
import { LayoutDashboard, Sparkles, BookOpenCheck, /* Bot, */ LineChart, Trophy, CalendarCheck, FileCheck2, Code2, Terminal, Layers, HelpCircle, GraduationCap, X } from "lucide-react";
import { useSystemMaintenance } from "../../../context/SystemMaintenanceContext";
import logoImg from "../../../assets/Logo.png";
import trainXImg from "../../../assets/TrainX.png";
import AppTooltip from "../../../components/ui/AppTooltip";
import SidebarNavGroups from "../../../components/Common/SidebarNavGroups";
import MobileDrawerFooter from "../../../components/Common/MobileDrawerFooter";
import { useMobileDrawer } from "../../../hooks/useMobileDrawer";
import "../Styles/ST_Sidebar.css";

function SidebarBrand({ collapsed, mobileOpen, subtitle }) {
  return (
    <Link
        to="/student"
        className="sidebar-brand"
      >
        <div className="sidebar-brand-logo-container">
          <img src={logoImg} alt="TrainX" className="sidebar-brand-logo" />
        </div>
        {(!collapsed || mobileOpen) && (
          <div className="sidebar-brand-text">
            <div className="brand-row">
              <span className="brand-name1">Train</span>
              <img src={trainXImg} alt="X" className="brand-x-img-student" />
            </div>
            <span className="sidebar-brand-sub">{subtitle || "Student"}</span>
          </div>
        )}
      </Link>
  );
}

const navGroups = [
  {
    id: "daily",
    label: "Workspace",
    items: [
      { title: "Overview", url: "/student", icon: LayoutDashboard, exact: true, moduleKey: "studentDashboard" },
      { title: "Attendance", url: "/student/attendance", icon: CalendarCheck, moduleKey: "attendance" },
      { title: "Batches", url: "/student/batches", icon: Code2, moduleKey: "studentBatches" },
    ],
  },
  {
    id: "learning",
    label: "Academics & Practice",
    items: [
      { title: "Learning Content", url: "/student/learning", icon: BookOpenCheck, moduleKey: "learningContent" },
      { title: "Practice Hub", url: "/student/practice", icon: Layers, moduleKey: "practiceCoding" },
      { title: "Quiz", url: "/student/quiz", icon: GraduationCap, moduleKey: "academicQuizzes" },
    ],
  },
  {
    id: "ai",
    label: "AI Prep",
    items: [
      { title: "AI Roadmap", url: "/student/roadmap", icon: Sparkles, moduleKey: "aiRoadmaps" },
      // { title: "AI Interview", url: "/student/ai-interview", icon: Bot, moduleKey: "aiInterviews" },
    ],
  },
  {
    id: "tracking",
    label: "Performance",
    items: [
      { title: "Progress", url: "/student/progress", icon: LineChart, moduleKey: "skillGapAnalysis" },
      { title: "Leaderboard", url: "/student/leaderboard", icon: Trophy, moduleKey: "studentLeaderboard" },
      { title: "Weekly Reports", url: "/student/weekly-reports", icon: FileCheck2, moduleKey: "weeklyReports" },
    ],
  },
];

const footerNavItems = [
  { title: "Support Tickets", url: "/student/help", icon: HelpCircle, moduleKey: "studentHelp" },
];

export function StudentSidebar({ collapsed, mobileOpen, onClose }) {
  const { pathname } = useLocation();
  const { isModuleEnabled } = useSystemMaintenance();
  const userInfo = useMobileDrawer(mobileOpen, onClose, "Student");

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.moduleKey || isModuleEnabled(item.moduleKey)),
    }))
    .filter((group) => group.items.length > 0);

  const visibleFooterItems = footerNavItems.filter(
    (item) => !item.moduleKey || isModuleEnabled(item.moduleKey)
  );

  const isActive = (url, exact) =>
    exact
      ? pathname === url
      : pathname === url || pathname.startsWith(url + "/");

  const handleNavClick = () => {
    if (onClose) onClose();
  };

  const renderItem = (item) => {
    const active = isActive(item.url, item.exact);
    return (
      <li key={item.url} className="sidebar-menu-item">
        <AppTooltip
          text={item.title}
          show={collapsed && !mobileOpen}
          position="right"
          isActive={active}
        >
          <Link
            to={item.url}
            className={`sidebar-menu-btn-student ${active ? "sidebar-menu-btn-student--active" : ""}`}
            onClick={handleNavClick}
          >
            <item.icon size={18} className="sidebar-icon-student" />
            {(!collapsed || mobileOpen) && <span className="sidebar-label-student">{item.title}</span>}
          </Link>
        </AppTooltip>
      </li>
    );
  };

  return (
    <aside className={`student-sidebar ${collapsed && !mobileOpen ? "sidebar--collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}>
      {/* Header */}
      <div className="sidebar-header-student">
        <SidebarBrand collapsed={collapsed} mobileOpen={mobileOpen} subtitle="Student" />
        <button
          type="button"
          className="mobile-drawer-close-btn"
          onClick={onClose}
          aria-label="Close navigation menu"
        >
          <X size={18} />
        </button>
      </div>

      {/* Nav */}
      <div className="sidebar-content">
        <SidebarNavGroups
          groups={visibleGroups}
          collapsed={collapsed}
          mobileOpen={mobileOpen}
          isActive={isActive}
          renderItem={renderItem}
        />
      </div>

      {/* Pinned Bottom Account Section */}
      <div className="sidebar-footer">
        {(!collapsed || mobileOpen) && visibleFooterItems.length > 0 && (
          <div className="sidebar-footer-group-label">Support</div>
        )}
        <ul className="sidebar-menu">
          {visibleFooterItems.map(renderItem)}
        </ul>
        <MobileDrawerFooter userInfo={userInfo} profileUrl="/student/profile" onClose={onClose} />
      </div>
    </aside>
  );
}
