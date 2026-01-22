// components/BookingHistory.jsx
import React, { useState, useEffect } from "react";
import axios from "axios";

const BookingHistory = () => {
  const [bookings, setBookings] = useState([]); // initialize as array
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const user = JSON.parse(localStorage.getItem("user") || "{}");
  const u_id = user.id || user.u_id;

  useEffect(() => {
    const fetchBookings = async () => {
      if (!u_id) return;

      try {
        setLoading(true);
        const res = await axios.get(
          `http://localhost:5000/api/bookings?u_id=${u_id}`
        );
        const now = new Date();

        const updatedBookings = (res.data || []).map((b) => {
          // Ensure end_time has seconds
          const endTime =
            b.end_time.length === 5 ? b.end_time + ":00" : b.end_time;
          const bookingEnd = new Date(`${b.b_date}T${endTime}`);

          let status = b.status || "upcoming"; // default
          if (status === "upcoming" && bookingEnd < now) {
            status = "completed";
          }

          return { ...b, status };
        });

        setBookings(updatedBookings);
      } catch (err) {
        console.error("Error fetching bookings:", err);
        setBookings([]);
      } finally {
        setLoading(false);
      }
    };

    fetchBookings();

    // Make fetchBookings globally callable for live updates
    window.updateBookings = fetchBookings;
  }, [u_id]);

  const filteredBookings =
    filter === "all" ? bookings : bookings.filter((b) => b.status === filter);

  const getStatusBadge = (status) => {
    const badges = {
      completed: "success",
      upcoming: "primary",
      cancelled: "danger",
    };
    return (
      <span className={`badge bg-${badges[status] || "secondary"}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  if (loading) return <h3 className="text-center py-5">Loading bookings...</h3>;

  const getSkillLabel = (skill) => {
    if (skill === null || skill === undefined) return "N/A";
    if (skill <= 0.4) return "Beginner";
    if (skill <= 0.7) return "Intermediate";
    return "Advanced";
  };

  return (
    <div className="container py-5">
      <h2 className="mb-4">Booking History</h2>

      {/* Filter Buttons */}
      <div className="d-flex gap-2 mb-4">
        {["all", "upcoming", "completed", "cancelled"].map((f) => (
          <button
            key={f}
            className={`btn ${
              filter === f ? "btn-primary" : "btn-outline-primary"
            }`}
            onClick={() => setFilter(f)}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {/* Bookings Table */}
      <div className="card shadow">
        <div className="table-responsive">
          <table className="table table-hover mb-0">
            <thead className="table-light">
              <tr>
                <th>Date & Time</th>
                <th>Players Invited</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBookings.map((booking) => (
                <tr key={booking.b_id}>
                  <td>
                    <div className="fw-bold">{booking.b_date}</div>
                    <div className="text-muted small">
                      {booking.start_time} – {booking.end_time}
                    </div>
                  </td>

                  {/* Players Invited */}
                  <td>
                    {booking.invited_players &&
                    booking.invited_players.length > 0 ? (
                      booking.invited_players.map((p, idx) => (
                        <div key={idx} className="small">
                          {p.name} ({p.contact}) - {p.position_needed} | Skill:{" "}
                          {getSkillLabel(p.skill)} [{p.invitation_status}]
                        </div>
                      ))
                    ) : (
                      <span className="text-muted">No invitations</span>
                    )}
                  </td>

                  <td>{getStatusBadge(booking.status)}</td>

                  <td>
                    <div className="d-flex gap-2">
                      <button className="btn btn-sm btn-outline-primary">
                        <i className="bi bi-eye"></i> View
                      </button>
                      {booking.status === "upcoming" && (
                        <button className="btn btn-sm btn-outline-danger">
                          <i className="bi bi-x-circle"></i> Cancel
                        </button>
                      )}
                      {booking.status === "completed" && (
                        <button className="btn btn-sm btn-outline-success">
                          <i className="bi bi-star"></i> Rate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredBookings.length === 0 && (
            <div className="text-center py-5">
              <i className="bi bi-calendar-x fs-1 text-muted mb-3"></i>
              <h5>No bookings found</h5>
              <p className="text-muted">
                You don't have any {filter} bookings.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BookingHistory;
