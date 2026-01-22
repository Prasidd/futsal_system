# ================== app.py ==================
from flask import Flask, request, jsonify
from flask_cors import CORS
import mysql.connector
from werkzeug.security import generate_password_hash, check_password_hash
import random
import string
from datetime import datetime, timedelta
import json
import numpy as np

app = Flask(__name__)
CORS(app)

# ================= DATABASE CONNECTION =================
def get_db_connection():
    return mysql.connector.connect(
        host="localhost",
        user="root",
        password="1234",
        database="futsal_booking_system"
    )

# ================= RECOMMENDATION HELPERS =================
def encode_player(position, skill):
    pos_map = {
        "goalkeeper": [1, 0, 0, 0],
        "defender":   [0, 1, 0, 0],
        "striker":    [0, 0, 1, 0],
        "midfielder": [0, 0, 0, 1],
    }
    return pos_map.get(position.lower(), [0, 0, 0, 0]) + [float(skill)]

def cosine_similarity(a, b):
    a = np.array(a)
    b = np.array(b)
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-8))

def get_team_pref(team_id):
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    cursor.execute(
        "SELECT pref_vector FROM team_preferences WHERE team_id = %s",
        (team_id,)
    )
    row = cursor.fetchone()
    cursor.close()
    conn.close()
    if row and row["pref_vector"]:
        return json.loads(row["pref_vector"])
    return None

def save_team_pref(team_id, vector):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO team_preferences (team_id, pref_vector)
        VALUES (%s, %s)
        ON DUPLICATE KEY UPDATE pref_vector = %s
    """, (
        team_id,
        json.dumps(vector),
        json.dumps(vector)
    ))
    conn.commit()
    cursor.close()
    conn.close()

def update_team_preference(team_id, player):
    new_vector = encode_player(player["position"], player.get("skill", 0.5))
    old_vector = get_team_pref(team_id)
    if old_vector:
        merged = (np.array(old_vector) + np.array(new_vector)) / 2
        save_team_pref(team_id, merged.tolist())
    else:
        save_team_pref(team_id, new_vector)

# ================= TEST ROUTE =================
@app.route("/", methods=["GET"])
def home():
    return "Backend is running!"

# ================= REGISTER =================
@app.route("/api/users/register", methods=["POST"])
def register_user():
    try:
        data = request.get_json()
        name = data.get("u_name")
        email = data.get("u_email")
        password = data.get("u_password")
        role = data.get("u_role")
        contact = data.get("u_contact", "")
        location = data.get("u_location", "")
        player_position = data.get("player_position") if role == "player" else None
        skill_level = data.get("skill_level", 0.5)

        if not name or not email or not password or not role:
            return jsonify({"message": "Missing required fields"}), 400

        hashed_password = generate_password_hash(password, method="pbkdf2:sha256")

        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT u_id FROM users WHERE u_email=%s", (email,))
        if cursor.fetchone():
            cursor.close()
            conn.close()
            return jsonify({"message": "Email already exists"}), 409

        cursor.execute("""
            INSERT INTO users
            (u_name, u_email, u_password, u_contact, u_role, u_location, player_position, skill_level)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
        """, (
            name, email, hashed_password, contact, role, location, player_position, skill_level
        ))

        conn.commit()
        cursor.close()
        conn.close()
        return jsonify({"message": "Registration successful"}), 201

    except Exception as e:
        print("REGISTER ERROR:", e)
        return jsonify({"message": "Server error"}), 500

# ================= LOGIN =================
@app.route("/api/users/login", methods=["POST"])
def login_user():
    try:
        data = request.get_json()
        email = data.get("u_email")
        password = data.get("u_password")

        if not email or not password:
            return jsonify({"message": "Email and password required"}), 400

        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM users WHERE u_email=%s", (email,))
        user = cursor.fetchone()

        if not user or not check_password_hash(user["u_password"], password):
            cursor.close()
            conn.close()
            return jsonify({"message": "Invalid email or password"}), 401

        response = {
            "id": user["u_id"],
            "name": user["u_name"],
            "email": user["u_email"],
            "role": user["u_role"],
            "location": user["u_location"]
        }

        cursor.close()
        conn.close()
        return jsonify(response), 200

    except Exception as e:
        print("LOGIN ERROR:", e)
        return jsonify({"message": "Server error"}), 500

# ================= CREATE BOOKING =================
@app.route("/api/bookings", methods=["POST"])
def create_booking():
    try:
        data = request.get_json()

        u_id = data.get("u_id")
        b_date = data.get("b_date")
        start_time = data.get("start_time")
        end_time = data.get("end_time")
        needs_players = bool(data.get("needs_players", False))
        num_players = int(data.get("num_players", 0))
        players = data.get("players", [])

        players_json = json.dumps(players)

        if not u_id or not b_date or not start_time or not end_time:
            return jsonify({"message": "Missing required booking fields"}), 400

        # ===== DATE & TIME VALIDATION =====
        b_date_obj = datetime.strptime(b_date, "%Y-%m-%d").date()
        now = datetime.now()
        today = now.date()

        start_dt = datetime.strptime(f"{b_date} {start_time}", "%Y-%m-%d %H:%M")

        if b_date_obj == today and start_dt < now:
            return jsonify({"message": "Cannot book past time slots for today"}), 400

        if needs_players and b_date_obj == today:
            if start_dt < now + timedelta(hours=3):
                return jsonify({"message": "Players must be invited at least 3 hours in advance"}), 400

        local_date = b_date_obj.strftime("%Y-%m-%d")

        conn = get_db_connection()
        cursor = conn.cursor()

        # ✅ Check existing booking
        cursor.execute("""
            SELECT b_id FROM bookings
            WHERE b_date=%s AND start_time=%s
        """, (local_date, start_time))

        if cursor.fetchone():
            cursor.close()
            conn.close()
            return jsonify({"message": "This date and time slot is already booked"}), 409

        # ✅ Generate booking reference
        random_suffix = "".join(random.choices(string.digits, k=4))
        b_reference = f"BK{b_date.replace('-', '')}{start_time.replace(':','')}{random_suffix}"
        b_reference = b_reference[:20]

        # ✅ Insert booking
        cursor.execute("""
            INSERT INTO bookings
            (b_reference, u_id, b_date, start_time, end_time,
             needs_players, num_players, players)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
        """, (
            b_reference,
            u_id,
            local_date,
            start_time,
            end_time,
            needs_players,
            num_players,
            players_json
        ))

        b_id = cursor.lastrowid

        # ✅ Insert player invitations + update preference
        if needs_players and players:
            for player in players:
                player_u_id = player.get("id")
                position_needed = player.get("position")

                cursor.execute("""
                    INSERT INTO player_invitations
                    (b_id, player_u_id, position_needed, invitation_status, invited_at)
                    VALUES (%s, %s, %s, %s, NOW())
                """, (b_id, player_u_id, position_needed, "pending"))

                try:
                    update_team_preference(u_id, {
                        "position": player.get("position"),
                        "skill": player.get("skill", 0.5)
                    })
                except Exception as e:
                    print("PREFERENCE UPDATE ERROR:", e)

        conn.commit()
        cursor.close()
        conn.close()

        return jsonify({
            "message": "Booking successful",
            "b_reference": b_reference
        }), 201

    except Exception as e:
        print("BOOKING ERROR:", e)
        return jsonify({"message": str(e)}), 500

# ========== GET BOOKED SLOTS BY DATE ==========
@app.route("/api/booked-slots", methods=["GET"])
def get_booked_slots():
    try:
        date = request.args.get("date")
        print("BOOKED SLOTS REQUEST DATE:", date)

        if not date:
            return jsonify([]), 200

        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            SELECT start_time, end_time
            FROM bookings
            WHERE b_date = %s
        """, (date,))

        slots = cursor.fetchall()
        print("SLOTS FROM DB:", slots)

        for s in slots:
            s["start_time"] = str(s["start_time"])
            s["end_time"] = str(s["end_time"])

        cursor.close()
        conn.close()

        return jsonify(slots), 200

    except Exception as e:
        print("BOOKED SLOTS ERROR:", e)
        return jsonify([]), 500

# ================= GET BOOKINGS =================
@app.route("/api/bookings", methods=["GET"])
def get_bookings():
    try:
        u_id = request.args.get("u_id")
        print("FETCH BOOKINGS FOR USER:", u_id)

        if not u_id:
            return jsonify([]), 200

        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            SELECT 
                b_id,
                b_reference,
                u_id,
                b_date,
                start_time,
                end_time,
                needs_players,
                num_players,
                players
            FROM bookings
            WHERE u_id = %s
            ORDER BY b_date DESC, start_time DESC
        """, (u_id,))

        bookings = cursor.fetchall()

        for booking in bookings:
            b_id = booking["b_id"]

            booking["start_time"] = str(booking["start_time"])
            booking["end_time"] = str(booking["end_time"])

            raw_players = booking.get("players")
            if raw_players:
                try:
                    booking["players"] = json.loads(raw_players)
                except:
                    booking["players"] = []
            else:
                booking["players"] = []

            cursor.execute("""
                SELECT 
                    pi.player_u_id,
                    u.u_name AS name,
                    u.u_contact AS contact,
                    u.skill_level AS skill,
                    pi.position_needed,
                    pi.invitation_status
                FROM player_invitations pi
                LEFT JOIN users u ON pi.player_u_id = u.u_id
                WHERE pi.b_id = %s
            """, (b_id,))

            booking["invited_players"] = cursor.fetchall()

        cursor.close()
        conn.close()

        return jsonify(bookings), 200

    except Exception as e:
        print("FETCH BOOKINGS ERROR:", e)
        return jsonify({"message": str(e)}), 500

# ================= GET PLAYERS =================
@app.route("/api/players", methods=["GET"])
def get_players():
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT 
                u_id AS id,
                u_name AS name,
                player_position AS position,
                skill_level AS skill,
                u_location AS location
            FROM users
            WHERE u_role = 'player'
        """)
        players = cursor.fetchall()
        cursor.close()
        conn.close()
        return jsonify(players), 200
    except Exception as e:
        print("FETCH PLAYERS ERROR:", e)
        return jsonify({"message": "Failed to fetch players"}), 500

# ================= CHECK TEAM PREFERENCE =================
@app.route("/api/team/<int:team_id>/has-preference", methods=["GET"])
def has_team_preference(team_id):
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT COUNT(*) AS count
            FROM bookings b
            WHERE b.u_id = %s AND b.needs_players = 1 AND JSON_LENGTH(b.players) > 0
        """, (team_id,))
        result = cursor.fetchone()
        cursor.close()
        conn.close()
        return jsonify({"hasPreference": result["count"] > 0}), 200
    except Exception as e:
        print("HAS PREFERENCE ERROR:", e)
        return jsonify({"message": str(e)}), 500

# ================= SMART RECOMMEND PLAYERS =================
@app.route("/api/recommendations/<int:team_id>", methods=["GET"])
def recommend_players(team_id):
    try:
        team_pref = get_team_pref(team_id)

        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            SELECT 
                u_id AS id,
                u_name AS name,
                player_position AS position,
                skill_level AS skill,
                u_location AS location
            FROM users
            WHERE u_role = 'player'
        """)
        players = cursor.fetchall()

        if not team_pref or not isinstance(team_pref, list):
            random.shuffle(players)
            cursor.close()
            conn.close()
            return jsonify(players[:5]), 200

        scored_players = []

        for p in players:
            try:
                skill = float(p["skill"]) if p["skill"] is not None else 0.5
                p_vector = encode_player(p["position"], skill)

                if len(p_vector) != len(team_pref):
                    continue

                base_sim = cosine_similarity(team_pref, p_vector)

                pref_skill = float(team_pref[-1])
                skill_diff = abs(skill - pref_skill)
                skill_bonus = max(0, 1 - skill_diff)

                score = (base_sim * 0.7) + (skill_bonus * 0.3)

                p["score"] = round(score, 3)
                scored_players.append(p)

            except Exception as inner_err:
                print("PLAYER SCORE ERROR:", inner_err)

        if not scored_players:
            random.shuffle(players)
            cursor.close()
            conn.close()
            return jsonify(players[:5]), 200

        scored_players.sort(key=lambda x: x["score"], reverse=True)
        top_5 = scored_players[:5]

        cursor.close()
        conn.close()

        return jsonify(top_5), 200

    except Exception as e:
        print("RECOMMENDATION ERROR:", e)
        return jsonify({"message": "Recommendation failed"}), 500

# ================= RUN SERVER =================
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
