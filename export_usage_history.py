import pymysql
import pymysql.cursors
import os
import csv
from datetime import datetime, timedelta

MYSQL_HOST = os.environ.get('MYSQL_HOST', 'localhost')
MYSQL_USER = os.environ.get('MYSQL_USER', 'root')
MYSQL_PASSWORD = os.environ.get('MYSQL_PASSWORD', 'hangfudao123')
MYSQL_DB = os.environ.get('MYSQL_DB', 'hangfudao')
MYSQL_PORT = int(os.environ.get('MYSQL_PORT', 3307))

EXPORT_ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'export_history')


def get_db_connection():
    print(f"Connecting to MySQL at {MYSQL_HOST}:{MYSQL_PORT}...")
    return pymysql.connect(
        host=MYSQL_HOST,
        user=MYSQL_USER,
        password=MYSQL_PASSWORD,
        database=MYSQL_DB,
        port=MYSQL_PORT,
        cursorclass=pymysql.cursors.DictCursor
    )


def adjust_time(dt_obj):
    if isinstance(dt_obj, datetime):
        return dt_obj + timedelta(hours=8)
    return dt_obj


def sanitize(name):
    return "".join([c for c in name if c.isalnum() or c in (' ', '-', '_')]).strip() or "unnamed"


def export_usage_history():
    current_time = datetime.now()
    folder_name = f"usage_history_{current_time.strftime('%Y%m%d_%H%M%S')}"
    export_dir = os.path.join(EXPORT_ROOT, folder_name)

    if not os.path.exists(export_dir):
        os.makedirs(export_dir)
        print(f"Created export directory: {export_dir}")

    try:
        conn = get_db_connection()
    except Exception as e:
        print(f"Error connecting to database: {e}")
        return

    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT 
                    ar.id as record_id,
                    ar.session_id,
                    ar.topic,
                    ar.difficulty,
                    ar.problem_text,
                    ar.submitted_code,
                    ar.diagnosis_result,
                    ar.is_correct,
                    ar.language,
                    ar.created_at,
                    st.student_id,
                    st.name as student_name,
                    st.class_name
                FROM answer_records ar
                LEFT JOIN students st ON ar.student_db_id = st.id
                ORDER BY ar.created_at DESC
            """)
            records = cursor.fetchall()

            if not records:
                print("No answer records found in database.")
                return

            print(f"Found {len(records)} answer records.")

            all_csv_data = []
            students_exported = set()

            for record in records:
                student_name = record['student_name'] or "Unknown"
                class_name = record['class_name'] or "Unknown"
                student_id_val = record['student_id'] or "N/A"
                created_dt = adjust_time(record['created_at'])
                created_str = str(created_dt)

                all_csv_data.append({
                    'Student Name': student_name,
                    'Student ID': student_id_val,
                    'Class': class_name,
                    'Record ID': record['record_id'],
                    'Session ID': record['session_id'] or '',
                    'Topic': record['topic'] or '',
                    'Difficulty': record['difficulty'] or '',
                    'Language': record['language'] or 'C',
                    'Is Correct': 'Yes' if record['is_correct'] else 'No',
                    'Problem Text': record['problem_text'] or '',
                    'Submitted Code': record['submitted_code'] or '',
                    'Diagnosis Result': record['diagnosis_result'] or '',
                    'Created At': created_str
                })

                safe_student_id = sanitize(student_id_val) if student_id_val and student_id_val != "N/A" else "anonymous"
                student_subdir = os.path.join(export_dir, safe_student_id)

                if not os.path.exists(student_subdir):
                    os.makedirs(student_subdir)

                if safe_student_id not in students_exported:
                    students_exported.add(safe_student_id)

                topic_label = sanitize(record['topic']) if record['topic'] else "general"
                is_correct_label = "correct" if record['is_correct'] else "wrong"
                filename = f"{created_dt.strftime('%Y-%m-%d')}_{topic_label}_{is_correct_label}_{record['record_id']}.txt"
                filepath = os.path.join(student_subdir, filename)

                with open(filepath, 'w', encoding='utf-8') as f:
                    f.write(f"Student: {student_name} ({student_id_val})\n")
                    f.write(f"Class: {class_name}\n")
                    f.write(f"Session ID: {record['session_id'] or 'N/A'}\n")
                    f.write(f"Time: {created_str}\n")
                    f.write(f"Topic: {record['topic'] or 'N/A'} | Difficulty: {record['difficulty'] or 'N/A'} | Language: {record['language'] or 'C'}\n")
                    f.write(f"Result: {'CORRECT' if record['is_correct'] else 'WRONG'}\n")
                    f.write("=" * 60 + "\n\n")
                    f.write("[Problem]\n")
                    f.write(f"{record['problem_text'] or 'N/A'}\n\n")
                    f.write("[Submitted Code]\n")
                    f.write(f"{record['submitted_code'] or 'N/A'}\n\n")
                    f.write("[Diagnosis]\n")
                    f.write(f"{record['diagnosis_result'] or 'N/A'}\n")

                print(f"Exported: {filepath}")

            csv_filepath = os.path.join(export_dir, 'usage_records_consolidated.csv')
            with open(csv_filepath, 'w', encoding='utf-8-sig', newline='') as csvfile:
                fieldnames = [
                    'Student Name', 'Student ID', 'Class', 'Record ID', 'Session ID',
                    'Topic', 'Difficulty', 'Language', 'Is Correct',
                    'Problem Text', 'Submitted Code', 'Diagnosis Result', 'Created At'
                ]
                writer = csv.DictWriter(csvfile, fieldnames=fieldnames)
                writer.writeheader()
                writer.writerows(all_csv_data)

            print(f"\nConsolidated CSV exported to: {csv_filepath}")

            with conn.cursor() as mastery_cursor:
                mastery_cursor.execute("""
                    SELECT 
                        st.student_id,
                        st.name as student_name,
                        st.class_name,
                        km.topic,
                        km.correct_count,
                        km.total_count,
                        km.mastery_level,
                        km.updated_at
                    FROM knowledge_mastery km
                    LEFT JOIN students st ON km.student_db_id = st.id
                    ORDER BY st.student_id, km.topic
                """)
                mastery_records = mastery_cursor.fetchall()

                if mastery_records:
                    mastery_csv = os.path.join(export_dir, 'knowledge_mastery_summary.csv')
                    mastery_data = []
                    for m in mastery_records:
                        total = m['total_count'] or 0
                        correct = m['correct_count'] or 0
                        accuracy = round(correct / total * 100, 1) if total > 0 else 0
                        mastery_data.append({
                            'Student Name': m['student_name'] or 'Unknown',
                            'Student ID': m['student_id'] or 'N/A',
                            'Class': m['class_name'] or 'Unknown',
                            'Topic': m['topic'],
                            'Correct Count': correct,
                            'Total Count': total,
                            'Accuracy (%)': accuracy,
                            'Mastery Level': m['mastery_level'] or '',
                            'Updated At': str(adjust_time(m['updated_at'])) if m['updated_at'] else ''
                        })

                    with open(mastery_csv, 'w', encoding='utf-8-sig', newline='') as f:
                        fieldnames = [
                            'Student Name', 'Student ID', 'Class', 'Topic',
                            'Correct Count', 'Total Count', 'Accuracy (%)',
                            'Mastery Level', 'Updated At'
                        ]
                        writer = csv.DictWriter(f, fieldnames=fieldnames)
                        writer.writeheader()
                        writer.writerows(mastery_data)

                    print(f"Knowledge mastery summary exported to: {mastery_csv}")

    finally:
        conn.close()


if __name__ == "__main__":
    export_usage_history()
