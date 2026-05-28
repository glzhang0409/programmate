"""
数据库模型定义 - 学生答题记录持久化存储
使用 SQLAlchemy ORM + MySQL
"""
from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
import json
from sqlalchemy import inspect, text

db = SQLAlchemy()


class Student(db.Model):
    """学生表"""
    __tablename__ = 'students'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    student_id = db.Column(db.String(50), unique=True, nullable=False, comment='学号')
    name = db.Column(db.String(100), default='', comment='姓名')
    class_name = db.Column(db.String(100), default='', comment='班级')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    # 关系
    answer_records = db.relationship('AnswerRecord', backref='student', lazy='dynamic')
    mastery_records = db.relationship('KnowledgeMastery', backref='student', lazy='dynamic')
    practice_problems = db.relationship('PracticeProblem', backref='student', lazy='dynamic')

    def to_dict(self):
        return {
            'id': self.id,
            'student_id': self.student_id,
            'name': self.name,
            'class_name': self.class_name,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }


class PracticeProblem(db.Model):
    """练习题目表 - 持久化存储每道生成/选取的题目"""
    __tablename__ = 'practice_problems'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    student_db_id = db.Column(db.Integer, db.ForeignKey('students.id'), nullable=False)
    topic = db.Column(db.String(100), nullable=False, comment='知识点（逗号分隔）')
    difficulty = db.Column(db.String(20), default='简单', comment='难度')
    language = db.Column(db.String(20), default='C', comment='编程语言')
    problem_text = db.Column(db.Text, nullable=False, comment='题目内容')
    standard_answer = db.Column(db.Text, default='', comment='标准答案')
    evaluation_mode = db.Column(db.String(20), default='ai', comment='评测方式: ai/testcase')
    test_cases_json = db.Column(db.Text, default='', comment='测试点JSON')
    test_case_generated_at = db.Column(db.DateTime, nullable=True, comment='测试点生成时间')
    source = db.Column(db.String(50), default='llm_generated', comment='来源: local_problem_bank/llm_generated/custom')
    local_problem_id = db.Column(db.String(100), default='', comment='本地题库ID（如有）')
    status = db.Column(db.String(20), default='in_progress', comment='状态: in_progress/solved/abandoned')
    attempt_count = db.Column(db.Integer, default=0, comment='提交次数')
    correct_count = db.Column(db.Integer, default=0, comment='正确次数')
    first_correct_at = db.Column(db.DateTime, nullable=True, comment='首次正确时间')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # 关系
    submissions = db.relationship('CodeSubmission', backref='problem', lazy='dynamic',
                                  order_by='CodeSubmission.created_at.desc()')

    def to_dict(self, include_submissions=False):
        test_cases = self.get_test_cases()
        result = {
            'id': self.id,
            'student_id': self.student.student_id if self.student else None,
            'topic': self.topic,
            'difficulty': self.difficulty,
            'language': self.language,
            'problem_text': self.problem_text,
            'standard_answer': self.standard_answer,
            'evaluation_mode': self.evaluation_mode or ('testcase' if test_cases else 'ai'),
            'test_cases': test_cases,
            'test_case_count': len(test_cases),
            'has_test_cases': bool(test_cases),
            'source': self.source,
            'status': self.status,
            'attempt_count': self.attempt_count,
            'correct_count': self.correct_count,
            'accuracy': round(self.correct_count / self.attempt_count * 100, 1) if self.attempt_count > 0 else 0,
            'first_correct_at': self.first_correct_at.isoformat() if self.first_correct_at else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }
        if include_submissions:
            result['submissions'] = [s.to_dict() for s in self.submissions.order_by(CodeSubmission.created_at.asc()).all()]
        return result

    def to_summary_dict(self):
        """精简摘要，用于列表展示"""
        # 截取题目前100个字符作为摘要
        summary = self.problem_text[:100] + '...' if len(self.problem_text) > 100 else self.problem_text
        return {
            'id': self.id,
            'topic': self.topic,
            'difficulty': self.difficulty,
            'language': self.language,
            'problem_summary': summary,
            'evaluation_mode': self.evaluation_mode or ('testcase' if self.get_test_cases() else 'ai'),
            'has_test_cases': bool(self.get_test_cases()),
            'status': self.status,
            'attempt_count': self.attempt_count,
            'correct_count': self.correct_count,
            'accuracy': round(self.correct_count / self.attempt_count * 100, 1) if self.attempt_count > 0 else 0,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }

    def get_test_cases(self):
        if not self.test_cases_json:
            return []
        try:
            data = json.loads(self.test_cases_json)
            return data if isinstance(data, list) else []
        except Exception:
            return []


class CodeSubmission(db.Model):
    """代码提交记录表 - 记录每次提交的代码和结果"""
    __tablename__ = 'code_submissions'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    problem_id = db.Column(db.Integer, db.ForeignKey('practice_problems.id'), nullable=False)
    student_db_id = db.Column(db.Integer, db.ForeignKey('students.id'), nullable=False)
    attempt_number = db.Column(db.Integer, default=1, comment='第几次提交')
    submitted_code = db.Column(db.Text, nullable=False, comment='提交的代码')
    diagnosis_result = db.Column(db.Text, default='', comment='诊断/判定结果')
    is_correct = db.Column(db.Boolean, default=False, comment='是否正确')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'problem_id': self.problem_id,
            'attempt_number': self.attempt_number,
            'submitted_code': self.submitted_code,
            'diagnosis_result': self.diagnosis_result,
            'is_correct': self.is_correct,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }


class AnswerRecord(db.Model):
    """答题记录表（保留兼容旧数据）"""
    __tablename__ = 'answer_records'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    student_db_id = db.Column(db.Integer, db.ForeignKey('students.id'), nullable=False)
    session_id = db.Column(db.String(64), comment='会话ID')
    topic = db.Column(db.String(50), comment='知识点')
    difficulty = db.Column(db.String(10), comment='难度')
    problem_text = db.Column(db.Text, comment='题目内容')
    submitted_code = db.Column(db.Text, comment='提交的代码')
    diagnosis_result = db.Column(db.Text, comment='诊断结果')
    is_correct = db.Column(db.Boolean, default=False, comment='是否正确')
    language = db.Column(db.String(20), default='C', comment='编程语言')
    practice_problem_id = db.Column(db.Integer, db.ForeignKey('practice_problems.id'), nullable=True, comment='关联的练习题目ID')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'student_id': self.student.student_id if self.student else None,
            'session_id': self.session_id,
            'topic': self.topic,
            'difficulty': self.difficulty,
            'problem_text': self.problem_text,
            'submitted_code': self.submitted_code,
            'is_correct': self.is_correct,
            'language': self.language,
            'practice_problem_id': self.practice_problem_id,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }


class KnowledgeMastery(db.Model):
    """知识点掌握度表"""
    __tablename__ = 'knowledge_mastery'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    student_db_id = db.Column(db.Integer, db.ForeignKey('students.id'), nullable=False)
    topic = db.Column(db.String(50), nullable=False, comment='知识点')
    correct_count = db.Column(db.Integer, default=0, comment='正确次数')
    total_count = db.Column(db.Integer, default=0, comment='总次数')
    mastery_level = db.Column(db.String(10), default='简单', comment='掌握难度级别')
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # 联合唯一约束：同一学生同一知识点只有一条记录
    __table_args__ = (
        db.UniqueConstraint('student_db_id', 'topic', name='uq_student_topic'),
    )

    def to_dict(self):
        return {
            'id': self.id,
            'student_id': self.student.student_id if self.student else None,
            'topic': self.topic,
            'correct_count': self.correct_count,
            'total_count': self.total_count,
            'mastery_level': self.mastery_level,
            'accuracy': round(self.correct_count / self.total_count * 100, 1) if self.total_count > 0 else 0,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }


def get_or_create_student(student_id, name='', class_name=''):
    """获取或创建学生记录"""
    student = Student.query.filter_by(student_id=student_id).first()
    if not student:
        student = Student(student_id=student_id, name=name, class_name=class_name)
        db.session.add(student)
        db.session.commit()
    return student


# ---------------------- 练习题目持久化 ----------------------

def save_practice_problem(student_id, topic, difficulty, problem_text,
                          standard_answer='', language='C', source='llm_generated',
                          local_problem_id='', evaluation_mode='ai', test_cases=None):
    """持久化保存一道练习题目，返回 PracticeProblem 对象。
    对于本地题库题目（有 local_problem_id），如果该学生已有相同题目记录则复用，
    避免同一道题产生多条历史记录。"""
    student = get_or_create_student(student_id)

    # 本地题库题目去重：同一学生 + 同一 local_problem_id 只保留一条记录
    if local_problem_id and source == 'local_problem_bank':
        existing = PracticeProblem.query.filter_by(
            student_db_id=student.id,
            local_problem_id=str(local_problem_id)
        ).first()
        if existing:
            # 复用已有记录，重置为进行中状态并更新时间
            existing.status = 'in_progress'
            existing.updated_at = datetime.utcnow()
            # 同步可能更新的字段
            existing.language = language
            existing.evaluation_mode = evaluation_mode
            if test_cases is not None:
                existing.test_cases_json = json.dumps(test_cases, ensure_ascii=False)
                existing.test_case_generated_at = datetime.utcnow() if test_cases else None
            if standard_answer:
                existing.standard_answer = standard_answer
            db.session.commit()
            return existing

    problem = PracticeProblem(
        student_db_id=student.id,
        topic=topic,
        difficulty=difficulty,
        language=language,
        problem_text=problem_text,
        standard_answer=standard_answer,
        evaluation_mode=evaluation_mode,
        test_cases_json=json.dumps(test_cases or [], ensure_ascii=False),
        test_case_generated_at=datetime.utcnow() if test_cases else None,
        source=source,
        local_problem_id=local_problem_id,
        status='in_progress'
    )
    db.session.add(problem)
    db.session.commit()

    # 清理超出限制的旧题目
    _trim_student_problems(student.id)

    return problem


def _trim_student_problems(student_db_id):
    """保留每个学生最近 MAX_PROBLEMS_PER_STUDENT 道题目，删除最早的及其提交。"""
    total = PracticeProblem.query.filter_by(student_db_id=student_db_id).count()
    if total <= MAX_PROBLEMS_PER_STUDENT:
        return
    overflow = total - MAX_PROBLEMS_PER_STUDENT
    oldest = (PracticeProblem.query
              .filter_by(student_db_id=student_db_id)
              .order_by(PracticeProblem.updated_at.asc())
              .limit(overflow)
              .all())
    for p in oldest:
        # 先删除关联的提交记录
        CodeSubmission.query.filter_by(problem_id=p.id).delete()
        # 清除 answer_records 中的外键引用
        AnswerRecord.query.filter_by(practice_problem_id=p.id).update(
            {AnswerRecord.practice_problem_id: None})
        db.session.delete(p)
    db.session.commit()


def update_practice_problem_answer(problem_id, standard_answer):
    """更新题目的标准答案（异步生成完成后调用）"""
    problem = PracticeProblem.query.get(problem_id)
    if problem:
        problem.standard_answer = standard_answer
        problem.updated_at = datetime.utcnow()
        db.session.commit()
    return problem


def update_practice_problem_assets(problem_id, standard_answer=None, evaluation_mode=None, test_cases=None):
    """更新题目的标准答案/评测方式/测试点"""
    problem = PracticeProblem.query.get(problem_id)
    if not problem:
        return None

    if standard_answer is not None:
        problem.standard_answer = standard_answer
    if evaluation_mode is not None:
        problem.evaluation_mode = evaluation_mode
    if test_cases is not None:
        problem.test_cases_json = json.dumps(test_cases, ensure_ascii=False)
        problem.test_case_generated_at = datetime.utcnow() if test_cases else None

    problem.updated_at = datetime.utcnow()
    db.session.commit()
    return problem


MAX_SUBMISSIONS_PER_PROBLEM = 10   # 每道题最多保留的提交记录数
MAX_PROBLEMS_PER_STUDENT = 200     # 每个学生最多保留的题目数


def save_code_submission(problem_id, student_id, submitted_code, diagnosis_result, is_correct):
    """保存一次代码提交，并更新题目统计与知识点掌握度。
    同时限制每道题最多保留 MAX_SUBMISSIONS_PER_PROBLEM 条提交。"""
    student = get_or_create_student(student_id)
    problem = PracticeProblem.query.get(problem_id)
    if not problem:
        return None

    # 计算本次提交序号
    attempt_number = problem.attempt_count + 1

    submission = CodeSubmission(
        problem_id=problem_id,
        student_db_id=student.id,
        attempt_number=attempt_number,
        submitted_code=submitted_code,
        diagnosis_result=diagnosis_result,
        is_correct=is_correct
    )
    db.session.add(submission)

    # 更新题目统计
    problem.attempt_count = attempt_number
    if is_correct:
        problem.correct_count += 1
        if not problem.first_correct_at:
            problem.first_correct_at = datetime.utcnow()
        problem.status = 'solved'
    problem.updated_at = datetime.utcnow()

    # 更新知识点掌握度
    topic = problem.topic
    if topic:
        mastery = KnowledgeMastery.query.filter_by(
            student_db_id=student.id, topic=topic
        ).first()
        if not mastery:
            mastery = KnowledgeMastery(
                student_db_id=student.id,
                topic=topic,
                correct_count=1 if is_correct else 0,
                total_count=1,
                mastery_level=problem.difficulty or '简单'
            )
            db.session.add(mastery)
        else:
            mastery.total_count += 1
            if is_correct:
                mastery.correct_count += 1
            mastery.mastery_level = problem.difficulty or '简单'
            mastery.updated_at = datetime.utcnow()

    db.session.commit()

    # 清理超出限制的旧提交
    _trim_submissions(problem_id)

    return submission


def _trim_submissions(problem_id):
    """保留每道题最近 MAX_SUBMISSIONS_PER_PROBLEM 条提交，删除更早的。"""
    total = CodeSubmission.query.filter_by(problem_id=problem_id).count()
    if total <= MAX_SUBMISSIONS_PER_PROBLEM:
        return
    overflow = total - MAX_SUBMISSIONS_PER_PROBLEM
    oldest = (CodeSubmission.query
              .filter_by(problem_id=problem_id)
              .order_by(CodeSubmission.created_at.asc())
              .limit(overflow)
              .all())
    for s in oldest:
        db.session.delete(s)
    db.session.commit()


def get_practice_history(student_id, topic=None, status=None, page=1, per_page=20):
    """查询学生的练习题目历史"""
    student = Student.query.filter_by(student_id=student_id).first()
    if not student:
        return {'problems': [], 'total': 0, 'page': page, 'pages': 0}

    query = PracticeProblem.query.filter_by(student_db_id=student.id)
    if topic:
        query = query.filter(PracticeProblem.topic.like(f'%{topic}%'))
    if status:
        query = query.filter_by(status=status)
    query = query.order_by(PracticeProblem.updated_at.desc())

    pagination = query.paginate(page=page, per_page=per_page, error_out=False)
    return {
        'problems': [p.to_summary_dict() for p in pagination.items],
        'total': pagination.total,
        'page': page,
        'pages': pagination.pages
    }


def get_practice_problem_detail(problem_id, student_id=None):
    """获取题目详情，包括所有提交记录"""
    problem = PracticeProblem.query.get(problem_id)
    if not problem:
        return None
    if student_id:
        student = Student.query.filter_by(student_id=student_id).first()
        if not student or problem.student_db_id != student.id:
            return None
    return problem.to_dict(include_submissions=True)


def get_topic_practice_stats(student_id):
    """获取学生各知识点的练习统计"""
    student = Student.query.filter_by(student_id=student_id).first()
    if not student:
        return []

    from sqlalchemy import func, case
    stats = db.session.query(
        PracticeProblem.topic,
        func.count(PracticeProblem.id).label('total_problems'),
        func.sum(case((PracticeProblem.status == 'solved', 1), else_=0)).label('solved_count'),
        func.sum(PracticeProblem.attempt_count).label('total_attempts'),
        func.sum(PracticeProblem.correct_count).label('total_correct'),
        func.max(PracticeProblem.updated_at).label('last_practice')
    ).filter_by(student_db_id=student.id).group_by(PracticeProblem.topic).all()

    result = []
    for s in stats:
        total_attempts = int(s.total_attempts or 0)
        total_correct = int(s.total_correct or 0)
        result.append({
            'topic': s.topic,
            'total_problems': s.total_problems,
            'solved_count': int(s.solved_count or 0),
            'total_attempts': total_attempts,
            'total_correct': total_correct,
            'accuracy': round(total_correct / total_attempts * 100, 1) if total_attempts > 0 else 0,
            'last_practice': s.last_practice.isoformat() if s.last_practice else None
        })
    return result


# ---------------------- 旧版答题记录（保留兼容） ----------------------

def save_answer_record(student_id, session_id, topic, difficulty, problem_text,
                       submitted_code, diagnosis_result, is_correct, language='C',
                       practice_problem_id=None):
    """保存答题记录并更新知识点掌握度"""
    student = get_or_create_student(student_id)

    # 保存答题记录
    record = AnswerRecord(
        student_db_id=student.id,
        session_id=session_id,
        topic=topic,
        difficulty=difficulty,
        problem_text=problem_text,
        submitted_code=submitted_code,
        diagnosis_result=diagnosis_result,
        is_correct=is_correct,
        language=language,
        practice_problem_id=practice_problem_id
    )
    db.session.add(record)

    # 更新知识点掌握度
    mastery = KnowledgeMastery.query.filter_by(
        student_db_id=student.id, topic=topic
    ).first()
    if not mastery:
        mastery = KnowledgeMastery(
            student_db_id=student.id,
            topic=topic,
            correct_count=1 if is_correct else 0,
            total_count=1,
            mastery_level=difficulty
        )
        db.session.add(mastery)
    else:
        mastery.total_count += 1
        if is_correct:
            mastery.correct_count += 1
        mastery.mastery_level = difficulty
        mastery.updated_at = datetime.utcnow()

    db.session.commit()
    return record


def ensure_practice_problem_schema():
    """为旧库补齐新字段，避免手工迁移。"""
    inspector = inspect(db.engine)
    if 'practice_problems' not in inspector.get_table_names():
        return

    columns = {col['name'] for col in inspector.get_columns('practice_problems')}
    alter_statements = []

    if 'evaluation_mode' not in columns:
        alter_statements.append(
            "ALTER TABLE practice_problems ADD COLUMN evaluation_mode VARCHAR(20) DEFAULT 'ai' COMMENT '评测方式: ai/testcase'"
        )
    if 'test_cases_json' not in columns:
        alter_statements.append(
            "ALTER TABLE practice_problems ADD COLUMN test_cases_json TEXT NULL COMMENT '测试点JSON'"
        )
    if 'test_case_generated_at' not in columns:
        alter_statements.append(
            "ALTER TABLE practice_problems ADD COLUMN test_case_generated_at DATETIME NULL COMMENT '测试点生成时间'"
        )

    if not alter_statements:
        return

    with db.engine.begin() as conn:
        for stmt in alter_statements:
            conn.execute(text(stmt))
