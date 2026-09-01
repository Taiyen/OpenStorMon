"""
Logging function

TODO: debug mode
TODO: look into logging module

"""
import sys

def log(message, pretty=False):

    called_from_name = sys._getframe(1).f_globals["__name__"]

    prev_func_name = sys._getframe().f_back.f_code.co_name

    print(f'{called_from_name} - {prev_func_name} - {message}')

    pass

