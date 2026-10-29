import unittest

from cas_auth import CASAuthenticationError, build_login_url, parse_service_response


class CASTestCase(unittest.TestCase):
    def test_build_login_url_encodes_service(self):
        url = build_login_url(
            "https://sso.buaa.edu.cn/login",
            "http://codementor.buaa.edu.cn/",
        )
        self.assertEqual(
            url,
            "https://sso.buaa.edu.cn/login?service=http%3A%2F%2Fcodementor.buaa.edu.cn%2F",
        )

    def test_parse_success_response(self):
        user = parse_service_response(
            """<cas:serviceResponse xmlns:cas="http://www.yale.edu/tp/cas">
              <cas:authenticationSuccess>
                <cas:user>zhangsan</cas:user>
                <cas:name>张三</cas:name>
                <cas:employeeNumber>12345</cas:employeeNumber>
              </cas:authenticationSuccess>
            </cas:serviceResponse>"""
        )
        self.assertEqual(user.username, "zhangsan")
        self.assertEqual(user.name, "张三")
        self.assertEqual(user.employee_number, "12345")

    def test_parse_failure_response(self):
        with self.assertRaisesRegex(CASAuthenticationError, "INVALID_TICKET"):
            parse_service_response(
                """<cas:serviceResponse xmlns:cas="http://www.yale.edu/tp/cas">
                  <cas:authenticationFailure code="INVALID_TICKET">
                    Ticket not recognized
                  </cas:authenticationFailure>
                </cas:serviceResponse>"""
            )


if __name__ == "__main__":
    unittest.main()
