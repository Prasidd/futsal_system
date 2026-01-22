// src/components/PlayerDashboard.jsx
import React, { useEffect, useState } from "react";
import axios from "axios";

const PlayerDashboard = () => {
  const [activeTab, setActiveTab] = useState("invitations");
  const [invitations, setInvitations] = useState([]);
  const [matchHistory, setMatchHistory] = useState([]);
  const [loadingInvitations, setLoadingInvitations] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [timeSlots, setTimeSlots] = useState({
    morning: false,
    afternoon: false,
    evening: true,
  });
  const [userProfile, setUserProfile] = useState({});

  const user = JSON.parse(localStorage.getItem("user") || "{}");

  // ✅ FIX: support both id and u_id
  const playerId = user?.id || user?.u_id;

  useEffect(() => {
    if (!playerId) {
      console.warn("Player ID not found in localStorage");
      setLoadingInvitations(false);
      setLoadingHistory(false);
      return;
    }

    const fetchData = async () => {
      try {
        // ================= Invitations =================
        setLoadingInvitations(true);
        const invRes = await axios.get(
          `http://localhost:5000/api/player-invitations/${playerId}`
        );
        setInvitations(invRes.data || []);
      } catch (err) {
        console.error("Invitation fetch failed:", err);
        setInvitations([]);
      } finally {
        setLoadingInvitations(false);
      }

      try {
        // ================= Match History =================
        setLoadingHistory(true);
        const historyRes = await axios.get(
          `http://localhost:5000/api/player-history/${playerId}`
        );
        setMatchHistory(historyRes.data || []);
      } catch (err) {
        console.error("History fetch failed:", err);
        setMatchHistory([]);
      } finally {
        setLoadingHistory(false);
      }

      try {
        // ================= Profile =================
        const profileRes = await axios.get(
          `http://localhost:5000/api/users/${playerId}`
        );
        setUserProfile(profileRes.data || {});
      } catch (err) {
        console.error("Profile fetch failed:", err);
      }
    };

    fetchData();
  }, [playerId]);

  // ====================== Invitation Response ======================
  const handleInvitationResponse = async (invitationId, response) => {
    try {
      await axios.put(
        `http://localhost:5000/api/player-invitations/${invitationId}/status`,
        { status: response }
      );

      // Refresh invitations
      const res = await axios.get(
        `http://localhost:5000/api/player-invitations/${playerId}`
      );
      setInvitations(res.data || []);

      // ✅ Refresh BookingHistory automatically
      if (window.updateBookings) window.updateBookings();

      alert(`Invitation ${response} successfully!`);
    } catch (error) {
      console.error("Failed to respond to invitation:", error);
      alert("Failed to respond. Try again.");
    }
  };

  // ====================== Availability ======================
  const toggleTimeSlot = (slot) => {
    setTimeSlots((prev) => ({
      ...prev,
      [slot]: !prev[slot],
    }));
  };

  const saveAvailability = () => {
    localStorage.setItem("playerAvailability", JSON.stringify(timeSlots));
    const selected = Object.entries(timeSlots)
      .filter(([, isSelected]) => isSelected)
      .map(([slot]) => slot.charAt(0).toUpperCase() + slot.slice(1));

    if (selected.length === 0) {
      alert("Please select at least one time slot!");
      return;
    }
    alert(`Availability saved! You are available in: ${selected.join(", ")}`);
  };

  // ====================== Render Functions ======================
  const renderInvitations = () => {
    if (loadingInvitations)
      return <h3 style={{ textAlign: "center" }}>Loading invitations...</h3>;

    return (
      <div>
        <h4 className="mb-4">Game Invitations</h4>
        {invitations.length === 0 ? (
          <div className="text-center py-5">
            <i className="bi bi-envelope fs-1 text-muted mb-3"></i>
            <h5>No invitations yet</h5>
            <p className="text-muted">
              You will see game invitations here when teams need players.
            </p>
          </div>
        ) : (
          <div className="row">
            {invitations.map((inv) => (
              <div key={inv.pi_id} className="col-md-6 mb-3">
                <div className="card h-100">
                  <div className="card-body">
                    <div className="d-flex justify-content-between align-items-start mb-2">
                      <h5 className="card-title mb-0">{inv.team_name}</h5>
                      <span
                        className={`badge ${
                          inv.invitation_status === "pending"
                            ? "bg-warning"
                            : inv.invitation_status === "accepted"
                            ? "bg-success"
                            : "bg-danger"
                        }`}
                      >
                        {inv.invitation_status}
                      </span>
                    </div>

                    <div className="mb-3">
                      <div className="d-flex align-items-center mb-1">
                        <i className="bi bi-calendar me-2 text-muted"></i>
                        <span className="fw-bold">{inv.b_date}</span>
                      </div>
                      <div className="d-flex align-items-center mb-1">
                        <i className="bi bi-clock me-2 text-muted"></i>
                        <span>
                          {inv.start_time} - {inv.end_time}
                        </span>
                      </div>
                      <div className="d-flex align-items-center mb-1">
                        <i className="bi bi-person-badge me-2 text-muted"></i>
                        <span>
                          Position:{" "}
                          <strong className="text-primary">
                            {inv.position_needed}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="d-flex align-items-center mb-1">
                      <i className="bi bi-telephone me-2 text-muted"></i>
                      <span>
                        Contact:{" "}
                        <strong className="text-success">
                          {inv.team_contact || "N/A"}
                        </strong>
                      </span>
                    </div>

                    {inv.invitation_status === "pending" && (
                      <div className="d-flex gap-2">
                        <button
                          className="btn btn-success btn-sm flex-fill"
                          onClick={() =>
                            handleInvitationResponse(inv.pi_id, "accepted")
                          }
                        >
                          Accept
                        </button>
                        <button
                          className="btn btn-danger btn-sm flex-fill"
                          onClick={() =>
                            handleInvitationResponse(inv.pi_id, "rejected")
                          }
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderHistory = () => {
    if (loadingHistory)
      return <h3 style={{ textAlign: "center" }}>Loading history...</h3>;

    return (
      <div>
        <h4 className="mb-4">Match History</h4>
        {matchHistory.length === 0 ? (
          <div className="text-center py-5">
            <i className="bi bi-calendar-x fs-1 text-muted mb-3"></i>
            <h5>No match history</h5>
            <p className="text-muted">You haven't played any matches yet.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover">
              <thead className="table-light">
                <tr>
                  <th>Date</th>
                  <th>Time</th>
                  <th>Team</th>
                  <th>Position</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {matchHistory.map((match) => (
                  <tr key={match.id}>
                    <td className="fw-bold">{match.b_date}</td>
                    <td>
                      {match.start_time} - {match.end_time}
                    </td>
                    <td>{match.team_name}</td>
                    <td>
                      <span className="badge bg-primary">
                        {match.position_needed}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          match.status === "completed"
                            ? "bg-success"
                            : "bg-warning"
                        }`}
                      >
                        {match.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderAvailability = () => (
    <div>
      <h4 className="mb-4">Set Your Availability</h4>
      <div className="row">
        {["morning", "afternoon", "evening"].map((slot) => (
          <div className="col-md-4 mb-3" key={slot}>
            <div
              className={`card text-center cursor-pointer ${
                timeSlots[slot] ? "border-primary bg-primary text-white" : ""
              }`}
              style={{ minHeight: "120px", cursor: "pointer" }}
              onClick={() => toggleTimeSlot(slot)}
            >
              <div className="card-body d-flex flex-column justify-content-center">
                <h5>{slot.charAt(0).toUpperCase() + slot.slice(1)}</h5>
                <div className="mt-2">
                  <i
                    className={`bi ${
                      timeSlots[slot] ? "bi-check-circle-fill" : "bi-circle"
                    } fs-4`}
                  ></i>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 d-flex justify-content-between">
        <button
          className="btn btn-outline-secondary"
          onClick={() =>
            setTimeSlots({ morning: false, afternoon: false, evening: false })
          }
        >
          Clear All
        </button>
        <button
          className="btn btn-primary"
          onClick={saveAvailability}
          disabled={!Object.values(timeSlots).some((slot) => slot)}
        >
          Save Availability
        </button>
      </div>
    </div>
  );

  const renderProfile = () => (
    <div>
      <h4 className="mb-4">Player Profile</h4>
      <div className="row">
        <div className="col-md-4 mb-4">
          <div className="card">
            <div className="card-body text-center">
              <div className="mb-3">
                <div
                  className="rounded-circle bg-primary d-inline-flex align-items-center justify-content-center"
                  style={{ width: "100px", height: "100px" }}
                >
                  <i className="bi bi-person fs-1 text-white"></i>
                </div>
              </div>
              <h5>{userProfile.u_name || user.u_name}</h5>
              <p className="text-muted">
                {userProfile.u_email || user.u_email}
              </p>
              <div className="d-flex flex-column gap-2 mb-3">
                <span className="badge bg-primary">
                  Position:{" "}
                  {userProfile.player_position || user.player_position}
                </span>
                <span className="badge bg-info">
                  Skill: {userProfile.skill_level || user.skill_level}
                </span>
                <span className="badge bg-success">
                  Location: {userProfile.u_location || user.u_location}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-8">
          <div className="card">
            <div className="card-body">
              <p>Profile form UI remains unchanged</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="container py-4">
      <div className="mb-4 d-flex justify-content-between align-items-center">
        <div>
          <h2>Player Dashboard</h2>
          <p className="text-muted mb-0">
            Welcome back,{" "}
            <span className="fw-bold text-primary">
              {user.u_name || "Player"}
            </span>
          </p>
        </div>
        <div className="badge bg-primary fs-6 p-2">
          {user.player_position || "Player"}
        </div>
      </div>

      <ul className="nav nav-tabs mb-4">
        {[
          { id: "invitations", label: "Invitations" },
          { id: "history", label: "History" },
          { id: "availability", label: "Availability" },
          { id: "profile", label: "Profile" },
        ].map((tab) => (
          <li className="nav-item" key={tab.id}>
            <button
              className={`nav-link ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          </li>
        ))}
      </ul>

      <div className="card border-top-0 rounded-top-0">
        <div className="card-body">
          {activeTab === "invitations" && renderInvitations()}
          {activeTab === "history" && renderHistory()}
          {activeTab === "availability" && renderAvailability()}
          {activeTab === "profile" && renderProfile()}
        </div>
      </div>
    </div>
  );
};

export default PlayerDashboard;
